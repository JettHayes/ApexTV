import { appErrorPayload, reportAppError } from '@/lib/app-error';
/* eslint-disable @typescript-eslint/no-explicit-any,no-console,@typescript-eslint/no-non-null-assertion */

import { NextRequest, NextResponse } from 'next/server';

import { invalidateUserAccessTokens } from '@/lib/access-token-invalidation';
import { getAuthInfoFromCookie } from '@/lib/auth';
import { getConfig } from '@/lib/config';
import { db, getStorage } from '@/lib/db';
import { sanitizeFeaturePermissions } from '@/lib/feature-permissions';
import { revokeAllRefreshTokens } from '@/lib/refresh-token';

export const runtime = 'nodejs';

// 支持的操作类型

async function terminateUserSessions(username: string, reason: string): Promise<void> {
  try {
    invalidateUserAccessTokens(username);
    await revokeAllRefreshTokens(username);
    const storage = getStorage();
    await storage.deleteAllPushSubscriptions?.(username);
    console.log(`Terminated all sessions for ${username}: ${reason}`);
  } catch (error) {
    reportAppError(error, "后台配置服务");
  }
}

const ACTIONS = [
  'add',
  'ban',
  'unban',
  'setAdmin',
  'cancelAdmin',
  'changePassword',
  'deleteUser',
  'updateUserApis',
  'userGroup',
  'updateUserGroups',
  'batchUpdateUserGroups',
] as const;

export async function POST(request: NextRequest) {
  const storageType = process.env.NEXT_PUBLIC_STORAGE_TYPE || 'localstorage';
  if (storageType === 'localstorage') {
    return NextResponse.json(
      {
        error: '不支持本地存储进行管理员配置',
      },
      { status: 400 }
    );
  }

  try {
    const body = await request.json();

    const authInfo = getAuthInfoFromCookie(request);
    if (!authInfo || !authInfo.username) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const username = authInfo.username;

    const {
      targetUsername, // 目标用户名
      targetPassword, // 目标用户密码（仅在添加用户时需要）
      action,
    } = body as {
      targetUsername?: string;
      targetPassword?: string;
      action?: (typeof ACTIONS)[number];
    };

    if (!action || !ACTIONS.includes(action)) {
      return NextResponse.json({ error: '参数格式错误' }, { status: 400 });
    }

    const isOwner = username === process.env.USERNAME;
    if (!isOwner) {
      const operator = await db.getUserInfoV2(username, { bypassCache: true });
      if (!operator || operator.banned || operator.role !== 'admin') {
        return NextResponse.json({ error: '权限不足' }, { status: 403 });
      }
      if (action === 'setAdmin' || action === 'cancelAdmin') {
        return NextResponse.json({ error: '仅站长可授予或撤销管理员权限' }, { status: 403 });
      }
    }

    const isSingle = action !== 'userGroup' && action !== 'batchUpdateUserGroups';
    if (isSingle && (typeof targetUsername !== 'string' || !targetUsername.trim())) {
      return NextResponse.json({ error: '缺少目标用户名' }, { status: 400 });
    }
    const targetEntry = isSingle && targetUsername
      ? await db.getUserInfoV2(targetUsername, { bypassCache: true })
      : null;
    if (isSingle) {
      const ownPassword = username === targetUsername && action === 'changePassword';
      if (targetUsername === process.env.USERNAME || targetEntry?.role === 'owner' ||
          (username === targetUsername && !ownPassword) ||
          (!isOwner && targetEntry && targetEntry.role !== 'user' && !ownPassword)) {
        return NextResponse.json({ error: '无权操作该账号' }, { status: 403 });
      }
    }

    const isStringList = (value: unknown): value is string[] =>
      Array.isArray(value) && value.every((item) => typeof item === 'string' && item.trim());
    if ((action === 'updateUserGroups' || action === 'batchUpdateUserGroups') &&
        !isStringList(body.userGroups)) {
      return NextResponse.json({ error: '用户组列表格式错误' }, { status: 400 });
    }
    if ((action === 'userGroup' || action === 'updateUserApis') &&
        body.enabledApis !== undefined && !isStringList(body.enabledApis)) {
      return NextResponse.json({ error: '采集源列表格式错误' }, { status: 400 });
    }

    switch (action) {
      case 'add': {
        if (targetEntry) {
          return NextResponse.json({ error: '用户已存在' }, { status: 400 });
        }
        // 检查新版本中是否已存在
        const existsV2 = await db.checkUserExistV2(targetUsername!);
        if (existsV2) {
          return NextResponse.json({ error: '用户已存在' }, { status: 400 });
        }
        if (!targetPassword) {
          return NextResponse.json(
            { error: '缺少目标用户密码' },
            { status: 400 }
          );
        }

        // 获取用户组信息
        const { userGroup } = body as { userGroup?: string };
        const tags = userGroup && userGroup.trim() ? [userGroup] : undefined;

        // 使用新版本创建用户
        await db.createUserV2(targetUsername!, targetPassword, 'user', tags);

        break;
      }
      case 'ban': {
        if (!targetEntry) {
          return NextResponse.json(
            { error: '目标用户不存在' },
            { status: 404 }
          );
        }
        // 只更新V2存储
        await db.updateUserInfoV2(targetUsername!, { banned: true });
        await terminateUserSessions(targetUsername!, 'user banned');
        break;
      }
      case 'unban': {
        if (!targetEntry) {
          return NextResponse.json(
            { error: '目标用户不存在' },
            { status: 404 }
          );
        }
        // 只更新V2存储
        await db.updateUserInfoV2(targetUsername!, { banned: false });
        break;
      }
      case 'setAdmin': {
        if (!targetEntry) {
          return NextResponse.json(
            { error: '目标用户不存在' },
            { status: 404 }
          );
        }
        if (targetEntry.role === 'admin') {
          return NextResponse.json(
            { error: '该用户已是管理员' },
            { status: 400 }
          );
        }
        // 只更新V2存储
        await db.updateUserInfoV2(targetUsername!, { role: 'admin' });
        break;
      }
      case 'cancelAdmin': {
        if (!targetEntry) {
          return NextResponse.json(
            { error: '目标用户不存在' },
            { status: 404 }
          );
        }
        if (targetEntry.role !== 'admin') {
          return NextResponse.json(
            { error: '目标用户不是管理员' },
            { status: 400 }
          );
        }
        // 只更新V2存储
        await db.updateUserInfoV2(targetUsername!, { role: 'user' });
        await terminateUserSessions(targetUsername!, 'admin role revoked');
        break;
      }
      case 'changePassword': {
        if (!targetEntry) {
          return NextResponse.json(
            { error: '目标用户不存在' },
            { status: 404 }
          );
        }
        if (!targetPassword) {
          return NextResponse.json({ error: '缺少新密码' }, { status: 400 });
        }

        await db.changePasswordV2(targetUsername!, targetPassword);
        await terminateUserSessions(targetUsername!, 'password changed by admin');
        break;
      }
      case 'deleteUser': {
        if (!targetEntry) {
          return NextResponse.json(
            { error: '目标用户不存在' },
            { status: 404 }
          );
        }

        // 先终止目标用户所有会话，再删除V2存储中的用户
        await terminateUserSessions(targetUsername!, 'user deleted');
        await db.deleteUserV2(targetUsername!);

        break;
      }
      case 'updateUserApis': {
        if (!targetEntry) {
          return NextResponse.json(
            { error: '目标用户不存在' },
            { status: 404 }
          );
        }

        const { enabledApis } = body as { enabledApis?: string[] };

        // 更新V2存储中的采集源权限
        await db.updateUserInfoV2(targetUsername!, {
          enabledApis: enabledApis && enabledApis.length > 0 ? enabledApis : []
        });

        break;
      }
      case 'userGroup': {
        // 用户组管理操作
        const { groupAction, groupName, enabledApis, permissions } = body as {
          groupAction: 'add' | 'edit' | 'delete';
          groupName: string;
          enabledApis?: string[];
          permissions?: string[];
        };
        if (typeof groupName !== 'string' || !groupName.trim()) {
          return NextResponse.json({ error: '请填写用户组名称' }, { status: 400 });
        }
        const adminConfig = await getConfig({ bypassCache: true });
        const normalizedPermissions = sanitizeFeaturePermissions(permissions);

        if (!adminConfig.UserConfig.Tags) {
          adminConfig.UserConfig.Tags = [];
        }

        switch (groupAction) {
          case 'add': {
            // 检查用户组是否已存在
            if (adminConfig.UserConfig.Tags.find(t => t.name === groupName)) {
              return NextResponse.json({ error: '用户组已存在' }, { status: 400 });
            }
            adminConfig.UserConfig.Tags.push({
              name: groupName,
              enabledApis: enabledApis || [],
              permissions: normalizedPermissions,
            });
            break;
          }
          case 'edit': {
            const groupIndex = adminConfig.UserConfig.Tags.findIndex(t => t.name === groupName);
            if (groupIndex === -1) {
              return NextResponse.json({ error: '用户组不存在' }, { status: 404 });
            }
            adminConfig.UserConfig.Tags[groupIndex].enabledApis = enabledApis || [];
            adminConfig.UserConfig.Tags[groupIndex].permissions = normalizedPermissions;
            break;
          }
          case 'delete': {
            const groupIndex = adminConfig.UserConfig.Tags.findIndex(t => t.name === groupName);
            if (groupIndex === -1) {
              return NextResponse.json({ error: '用户组不存在' }, { status: 404 });
            }

            // 查找使用该用户组的所有用户（从V2存储中查找）
            const affectedUsers = await db.getUsersByTag(groupName);

            // 先验证全部成员，防止管理员通过删除用户组间接修改受保护账号。
            const changes = new Map<string, string[]>();
            for (const member of affectedUsers) {
              const info = await db.getUserInfoV2(member);
              if (!info?.tags?.includes(groupName)) continue;
              if (member === process.env.USERNAME || info.role === 'owner' ||
                  (!isOwner && info.role !== 'user')) {
                return NextResponse.json({ error: '该用户组含受保护账号，请联系站长处理' }, { status: 403 });
              }
              changes.set(member, info.tags.filter((tag) => tag !== groupName));
            }
            for (const [member, tags] of changes) {
              await db.updateUserInfoV2(member, { tags });
            }

            // 删除用户组
            adminConfig.UserConfig.Tags.splice(groupIndex, 1);

            // 记录删除操作的影响
            console.log(`删除用户组 "${groupName}"，影响用户: ${affectedUsers.length > 0 ? affectedUsers.join(', ') : '无'}`);

            break;
          }
          default:
            return NextResponse.json({ error: '未知的用户组操作' }, { status: 400 });
        }
        await db.saveAdminConfig(adminConfig);
        break;
      }
      case 'updateUserGroups': {
        if (!targetEntry) {
          return NextResponse.json({ error: '目标用户不存在' }, { status: 404 });
        }

        const { userGroups } = body as { userGroups: string[] };

        // 更新用户的用户组
        if (userGroups && userGroups.length > 0) {
          // 只更新V2存储
          await db.updateUserInfoV2(targetUsername!, { tags: userGroups });
        } else {
          // 如果为空数组或未提供，则删除该字段，表示无用户组
          await db.updateUserInfoV2(targetUsername!, { tags: [] });
        }

        break;
      }
      case 'batchUpdateUserGroups': {
        const { usernames, userGroups } = body as { usernames: string[]; userGroups: string[] };

        if (!isStringList(usernames) || !usernames.length) {
          return NextResponse.json({ error: '请提供有效的用户名列表' }, { status: 400 });
        }
        const members = new Set(usernames);
        for (const member of members) {
          if (member === process.env.USERNAME) {
            return NextResponse.json({ error: '无法批量操作站长' }, { status: 403 });
          }
          const info = await db.getUserInfoV2(member);
          if (!info) return NextResponse.json({ error: '目标用户不存在' }, { status: 404 });
          if (info.role === 'owner' || (!isOwner && info.role !== 'user')) {
            return NextResponse.json({ error: '列表包含无权操作的用户' }, { status: 403 });
          }
        }
        for (const member of members) {
          await db.updateUserInfoV2(member, { tags: userGroups });
        }
        break;
      }
      default:
        return NextResponse.json({ error: '未知操作' }, { status: 400 });
    }

    return NextResponse.json(
      { ok: true },
      {
        headers: {
          'Cache-Control': 'no-store', // 管理员配置不缓存
        },
      }
    );
  } catch (error) {
    reportAppError(error, "用户管理操作失败");
    return NextResponse.json(
      {...{
        error: '用户管理操作失败',
        details: (error as Error).message,
      }, ...appErrorPayload(error, "后台配置服务", 500)},
      { status: 500 }
    );
  }
}
