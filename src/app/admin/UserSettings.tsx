'use client';

/* eslint-disable @typescript-eslint/no-explicit-any, no-console, @typescript-eslint/no-non-null-assertion,react-hooks/exhaustive-deps,@typescript-eslint/no-empty-function */

import { Loader2, Monitor, Search, Smartphone, Tablet, X } from 'lucide-react';

import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';

import { AdminConfig } from '@/lib/admin.types';

import { readJsonResponse } from '@/lib/app-error';
import { getAuthInfoFromBrowserCookie } from '@/lib/auth';

import { FEATURE_PERMISSION_OPTIONS } from '@/lib/feature-permissions';

import { AnimatedNumber, NumberFlowGroup } from '@/components/motion';

import { ApexButton } from '@/components/ui/ApexButton';

import {
  adminBtnTone,
  DEFAULT_GROUP_PERMISSIONS,
  AlertModal,
  useAlertModal,
  showError,
  showSuccess,
  useLoadingState,
} from './AdminShared';

// 与 getUserFeatureAccessMap、getAvailableApiSites 的权限优先级保持一致。
function PermissionPreview({
  config,
  user,
}: {
  config: AdminConfig;
  user: AdminConfig['UserConfig']['Users'][number];
}) {
  if (user.banned) return <p>该账号已封禁，无法使用站点。</p>;
  const groups = (config.UserConfig.Tags || []).filter((group) =>
    user.tags?.includes(group.name)
  );
  const unrestricted = user.role !== 'user' || !user.tags?.length;
  const features = FEATURE_PERMISSION_OPTIONS.filter(
    (feature) =>
      unrestricted ||
      groups.some((group) => group.permissions?.includes(feature.key))
  );
  const keys = new Set(
    user.enabledApis?.length
      ? user.enabledApis
      : groups.flatMap((group) => group.enabledApis || [])
  );
  const sources = config.SourceConfig.filter(
    (source) => !source.disabled && (!keys.size || keys.has(source.key))
  );
  const names = (special: boolean) =>
    sources
      .filter(
        (source) =>
          Boolean(config.SpecialSourceApis?.includes(source.key)) === special
      )
      .map((source) => source.name)
      .join('、') || '无';
  return (
    <div className='max-w-2xl space-y-2 whitespace-normal break-words text-apex-text'>
      <p>功能权限 · {features.map((item) => item.label).join('、') || '无'}</p>
      <p>普通视频源 · {names(false)}</p>
      <p>特殊视频源 · {names(true)}</p>
      <p className='text-xs text-apex-muted'>
        视频源范围来自
        {user.enabledApis?.length
          ? '个人设置'
          : keys.size
            ? '用户组'
            : '全部已启用的视频源'}
        。实际可用功能还取决于站点开关和服务状态。
      </p>
    </div>
  );
}

// 用户配置组件
interface UserConfigProps {
  pendingUsers: number;
  goToMigration: () => void;
  config: AdminConfig | null;
  role: 'owner' | 'admin' | null;
  refreshConfig: () => Promise<void>;
  usersV2: Array<{
    username: string;
    role: 'owner' | 'admin' | 'user';
    banned: boolean;
    tags?: string[];
    oidcSub?: string;
    enabledApis?: string[];
    created_at: number;
  }> | null;
  userPage: number;
  userTotalPages: number;
  userTotal: number;
  fetchUsersV2: (page: number, search?: string) => Promise<void>;
  userListLoading: boolean;
  userSearch: string;
  setUserSearch: (value: string) => void;
}

export const UserConfig = ({
  config,
  role,
  pendingUsers,
  goToMigration,
  refreshConfig,
  usersV2,
  userPage,
  userTotalPages,
  userTotal,
  fetchUsersV2,
  userListLoading,
  userSearch,
  setUserSearch,
}: UserConfigProps) => {
  const { alertModal, showAlert, hideAlert } = useAlertModal();
  const { isLoading, withLoading } = useLoadingState();
  const [showAddUserForm, setShowAddUserForm] = useState(false);
  const [showChangePasswordForm, setShowChangePasswordForm] = useState(false);
  const [showAddUserGroupForm, setShowAddUserGroupForm] = useState(false);
  const [showEditUserGroupForm, setShowEditUserGroupForm] = useState(false);
  const [newUser, setNewUser] = useState({
    username: '',
    password: '',
    userGroup: '', // 新增用户组字段
  });
  const [changePasswordUser, setChangePasswordUser] = useState({
    username: '',
    password: '',
  });
  const [newUserGroup, setNewUserGroup] = useState({
    name: '',
    enabledApis: [] as string[],
    permissions: [...DEFAULT_GROUP_PERMISSIONS] as string[],
  });
  const [editingUserGroup, setEditingUserGroup] = useState<{
    name: string;
    enabledApis: string[];
    permissions: string[];
  } | null>(null);
  const [showConfigureApisModal, setShowConfigureApisModal] = useState(false);
  const [selectedUser, setSelectedUser] = useState<{
    username: string;
    role: 'user' | 'admin' | 'owner';
    enabledApis?: string[];
    tags?: string[];
  } | null>(null);
  const [selectedApis, setSelectedApis] = useState<string[]>([]);
  const [showConfigureUserGroupModal, setShowConfigureUserGroupModal] =
    useState(false);
  const [selectedUserForGroup, setSelectedUserForGroup] = useState<{
    username: string;
    role: 'user' | 'admin' | 'owner';
    tags?: string[];
  } | null>(null);
  const [selectedUserGroups, setSelectedUserGroups] = useState<string[]>([]);
  const [selectedUsers, setSelectedUsers] = useState<Set<string>>(new Set());
  const [showBatchUserGroupModal, setShowBatchUserGroupModal] = useState(false);
  const [selectedUserGroup, setSelectedUserGroup] = useState<string>('');
  const [showDeleteUserGroupModal, setShowDeleteUserGroupModal] =
    useState(false);
  const [deletingUserGroup, setDeletingUserGroup] = useState<{
    name: string;
    affectedUsers: Array<{
      username: string;
      role: 'user' | 'admin' | 'owner';
    }>;
  } | null>(null);
  const [showDeleteUserModal, setShowDeleteUserModal] = useState(false);
  const [deletingUser, setDeletingUser] = useState<string | null>(null);
  const [showUserDevicesModal, setShowUserDevicesModal] = useState(false);
  const [selectedDeviceUsername, setSelectedDeviceUsername] = useState<
    string | null
  >(null);
  const [userDevices, setUserDevices] = useState<
    Array<{
      tokenId: string;
      deviceInfo: string;
      createdAt: number;
      lastUsed: number;
      expiresAt: number;
      isCurrent?: boolean;
    }>
  >([]);
  const [userDevicesLoading, setUserDevicesLoading] = useState(false);
  const [revokingUserDevice, setRevokingUserDevice] = useState<string | null>(
    null
  );
  const [tab, setTab] = useState<'users' | 'groups'>('users');
  const [previewName, setPreviewName] = useState<string | null>(null);
  const trimmedUserSearch = userSearch.trim();

  // 当前登录用户名
  const currentUsername = getAuthInfoFromBrowserCookie()?.username || null;

  // 查看用户设备弹窗打开时锁定背景滚动，避免滚动穿透
  useEffect(() => {
    if (!showUserDevicesModal) return;

    const scrollY = window.scrollY;
    const originalStyle = {
      position: document.body.style.position,
      top: document.body.style.top,
      width: document.body.style.width,
      overflow: document.body.style.overflow,
    };

    document.body.style.position = 'fixed';
    document.body.style.top = `-${scrollY}px`;
    document.body.style.width = '100%';
    document.body.style.overflow = 'hidden';

    return () => {
      document.body.style.position = originalStyle.position;
      document.body.style.top = originalStyle.top;
      document.body.style.width = originalStyle.width;
      document.body.style.overflow = originalStyle.overflow;
      window.scrollTo(0, scrollY);
    };
  }, [showUserDevicesModal]);

  const displayUsers: Array<{
    username: string;
    role: 'owner' | 'admin' | 'user';
    banned?: boolean;
    enabledApis?: string[];
    tags?: string[];
    created_at?: number;
    oidcSub?: string;
  }> = usersV2 ? usersV2 : config?.UserConfig?.Users || [];

  // 选中状态跨页保留，表头复选框只影响当前页。
  const selectableNames = useMemo(
    () =>
      displayUsers
        .filter(
          (user) =>
            user.username !== currentUsername &&
            user.role !== 'owner' &&
            (role === 'owner' || (role === 'admin' && user.role === 'user'))
        )
        .map((user) => user.username),
    [displayUsers, role, currentUsername]
  );
  const selectAllUsers =
    selectableNames.length > 0 &&
    selectableNames.every((name) => selectedUsers.has(name));

  // 获取用户组列表
  const userGroups = config?.UserConfig?.Tags || [];

  // 处理用户组相关操作
  const handleUserGroupAction = async (
    action: 'add' | 'edit' | 'delete',
    groupName: string,
    enabledApis?: string[],
    permissions?: string[]
  ) => {
    return withLoading(`userGroup_${action}_${groupName}`, async () => {
      try {
        const res = await fetch('/api/admin/user', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'userGroup',
            groupAction: action,
            groupName,
            enabledApis,
            permissions,
          }),
        });

        if (!res.ok) {
          const data = await readJsonResponse<any>(res, '管理设置');
          throw new Error(data.error || `操作失败: ${res.status}`);
        }

        await refreshConfig();

        if (action === 'add') {
          setNewUserGroup({
            name: '',
            enabledApis: [],
            permissions: [...DEFAULT_GROUP_PERMISSIONS],
          });
          setShowAddUserGroupForm(false);
        } else if (action === 'edit') {
          setEditingUserGroup(null);
          setShowEditUserGroupForm(false);
        }

        showSuccess(
          action === 'add'
            ? '用户组添加成功'
            : action === 'edit'
              ? '用户组更新成功'
              : '用户组删除成功',
          showAlert
        );
      } catch (err) {
        showError(err instanceof Error ? err.message : '操作失败', showAlert);
        throw err;
      }
    });
  };

  const handleAddUserGroup = () => {
    if (!newUserGroup.name.trim()) return;
    handleUserGroupAction(
      'add',
      newUserGroup.name,
      newUserGroup.enabledApis,
      newUserGroup.permissions
    );
  };

  const handleEditUserGroup = () => {
    if (!editingUserGroup?.name.trim()) return;
    handleUserGroupAction(
      'edit',
      editingUserGroup.name,
      editingUserGroup.enabledApis,
      editingUserGroup.permissions
    );
  };

  const handleDeleteUserGroup = (groupName: string) =>
    withLoading('previewGroup', async () => {
      try {
        const params = new URLSearchParams({ group: groupName });
        const response = await fetch('/api/admin/users?' + params, {
          cache: 'no-store',
        });
        const data = await readJsonResponse<{
          users?: NonNullable<typeof deletingUserGroup>['affectedUsers'];
          error?: string;
        }>(response, '用户组成员');
        if (!response.ok || !Array.isArray(data.users))
          throw new Error(data.error || '无法核对受影响的账号');
        setDeletingUserGroup({ name: groupName, affectedUsers: data.users });
        setShowDeleteUserGroupModal(true);
      } catch (error) {
        showError(
          error instanceof Error ? error.message : '读取用户组失败',
          showAlert
        );
      }
    });

  const handleConfirmDeleteUserGroup = async () => {
    if (!deletingUserGroup) return;

    try {
      await handleUserGroupAction('delete', deletingUserGroup.name);
      setShowDeleteUserGroupModal(false);
      setDeletingUserGroup(null);
    } catch (err) {
      // 错误处理已在 handleUserGroupAction 中处理
    }
  };

  const handleStartEditUserGroup = (group: {
    name: string;
    enabledApis: string[];
    permissions?: string[];
  }) => {
    setEditingUserGroup({
      ...group,
      permissions: group.permissions || [],
    });
    setShowEditUserGroupForm(true);
    setShowAddUserGroupForm(false);
  };

  // 为用户分配用户组
  const handleAssignUserGroup = async (
    username: string,
    userGroups: string[]
  ) => {
    return withLoading(`assignUserGroup_${username}`, async () => {
      try {
        const res = await fetch('/api/admin/user', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            targetUsername: username,
            action: 'updateUserGroups',
            userGroups,
          }),
        });

        if (!res.ok) {
          const data = await readJsonResponse<any>(res, '管理设置');
          throw new Error(data.error || `操作失败: ${res.status}`);
        }

        await refreshConfig();
        showSuccess('用户组分配成功', showAlert);
      } catch (err) {
        showError(err instanceof Error ? err.message : '操作失败', showAlert);
        throw err;
      }
    });
  };

  const handleBanUser = async (uname: string) => {
    await withLoading(`banUser_${uname}`, () => handleUserAction('ban', uname));
  };

  const handleUnbanUser = async (uname: string) => {
    await withLoading(`unbanUser_${uname}`, () =>
      handleUserAction('unban', uname)
    );
  };

  const handleSetAdmin = async (uname: string) => {
    await withLoading(`setAdmin_${uname}`, () =>
      handleUserAction('setAdmin', uname)
    );
  };

  const handleRemoveAdmin = async (uname: string) => {
    await withLoading(`removeAdmin_${uname}`, () =>
      handleUserAction('cancelAdmin', uname)
    );
  };

  const handleAddUser = async () => {
    if (!newUser.username || !newUser.password) return;
    await withLoading('addUser', async () => {
      await handleUserAction(
        'add',
        newUser.username,
        newUser.password,
        newUser.userGroup
      );
      setNewUser({ username: '', password: '', userGroup: '' });
      setShowAddUserForm(false);
    });
  };

  const handleChangePassword = async () => {
    if (!changePasswordUser.username || !changePasswordUser.password) return;
    await withLoading(
      `changePassword_${changePasswordUser.username}`,
      async () => {
        await handleUserAction(
          'changePassword',
          changePasswordUser.username,
          changePasswordUser.password
        );
        setChangePasswordUser({ username: '', password: '' });
        setShowChangePasswordForm(false);
      }
    );
  };

  const handleShowChangePasswordForm = (username: string) => {
    setChangePasswordUser({ username, password: '' });
    setShowChangePasswordForm(true);
    setShowAddUserForm(false); // 关闭添加用户表单
  };

  const handleDeleteUser = (username: string) => {
    setDeletingUser(username);
    setShowDeleteUserModal(true);
  };

  const getDeviceIcon = (deviceInfo: string) => {
    const info = deviceInfo.toLowerCase();

    if (
      info.includes('mobile') ||
      info.includes('iphone') ||
      info.includes('android')
    ) {
      return Smartphone;
    }

    if (info.includes('tablet') || info.includes('ipad')) {
      return Tablet;
    }

    return Monitor;
  };

  const handleViewUserDevices = async (username: string) => {
    setSelectedDeviceUsername(username);
    setShowUserDevicesModal(true);
    setUserDevices([]);
    setUserDevicesLoading(true);

    try {
      const params = new URLSearchParams({ username });
      const res = await fetch(`/api/admin/user-devices?${params.toString()}`, {
        cache: 'no-store',
      });

      if (!res.ok) {
        const data = await readJsonResponse<any>(res, '管理设置');
        throw new Error(data.error || `获取设备失败: ${res.status}`);
      }

      const data = await readJsonResponse<any>(res, '管理设置');
      setUserDevices(Array.isArray(data.devices) ? data.devices : []);
    } catch (err) {
      showError(err instanceof Error ? err.message : '获取设备失败', showAlert);
      setShowUserDevicesModal(false);
      setSelectedDeviceUsername(null);
    } finally {
      setUserDevicesLoading(false);
    }
  };

  const handleRevokeUserDevice = async (tokenId: string) => {
    if (!selectedDeviceUsername) return;

    setRevokingUserDevice(tokenId);
    try {
      const res = await fetch('/api/admin/user-devices', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: selectedDeviceUsername,
          tokenId,
        }),
      });

      if (!res.ok) {
        const data = await readJsonResponse<any>(res, '管理设置');
        throw new Error(data.error || `登出设备失败: ${res.status}`);
      }

      setUserDevices((prev) =>
        prev.filter((device) => device.tokenId !== tokenId)
      );
      showSuccess('设备已登出', showAlert);
    } catch (err) {
      showError(err instanceof Error ? err.message : '登出设备失败', showAlert);
    } finally {
      setRevokingUserDevice(null);
    }
  };

  const handleConfigureUserApis = (user: {
    username: string;
    role: 'user' | 'admin' | 'owner';
    enabledApis?: string[];
  }) => {
    setSelectedUser(user);
    setSelectedApis(user.enabledApis || []);
    setShowConfigureApisModal(true);
  };

  const handleConfigureUserGroup = (user: {
    username: string;
    role: 'user' | 'admin' | 'owner';
    tags?: string[];
  }) => {
    setSelectedUserForGroup(user);
    setSelectedUserGroups(user.tags || []);
    setShowConfigureUserGroupModal(true);
  };

  const handleSaveUserGroups = async () => {
    if (!selectedUserForGroup) return;

    await withLoading(
      `saveUserGroups_${selectedUserForGroup.username}`,
      async () => {
        try {
          await handleAssignUserGroup(
            selectedUserForGroup.username,
            selectedUserGroups
          );
          setShowConfigureUserGroupModal(false);
          setSelectedUserForGroup(null);
          setSelectedUserGroups([]);
        } catch (err) {
          // 错误处理已在 handleAssignUserGroup 中处理
        }
      }
    );
  };

  // 处理用户选择
  const handleSelectUser = useCallback((username: string, checked: boolean) => {
    setSelectedUsers((prev) => {
      const newSelectedUsers = new Set(prev);
      if (checked) {
        newSelectedUsers.add(username);
      } else {
        newSelectedUsers.delete(username);
      }
      return newSelectedUsers;
    });
  }, []);

  const handleSelectAllUsers = (checked: boolean) => {
    setSelectedUsers((previous) => {
      const next = new Set(previous);
      for (const name of selectableNames) {
        if (checked) next.add(name);
        else next.delete(name);
      }
      return next;
    });
  };

  const handleBatchSetUserGroup = async (userGroup: string) => {
    if (selectedUsers.size === 0) return;

    await withLoading('batchSetUserGroup', async () => {
      try {
        const res = await fetch('/api/admin/user', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'batchUpdateUserGroups',
            usernames: Array.from(selectedUsers),
            userGroups: userGroup === '' ? [] : [userGroup],
          }),
        });

        if (!res.ok) {
          const data = await readJsonResponse<any>(res, '管理设置');
          throw new Error(data.error || `操作失败: ${res.status}`);
        }

        const userCount = selectedUsers.size;
        setSelectedUsers(new Set());
        setShowBatchUserGroupModal(false);
        setSelectedUserGroup('');
        await refreshConfig();
        showSuccess(
          `已为 ${userCount} 个用户设置用户组: ${userGroup}`,
          showAlert
        );
      } catch (err) {
        showError('批量设置用户组失败', showAlert);
        throw err;
      }
    });
  };

  // 提取URL域名的辅助函数
  const extractDomain = (url: string): string => {
    try {
      const urlObj = new URL(url);
      return urlObj.hostname;
    } catch {
      // 如果URL格式不正确，返回原字符串
      return url;
    }
  };

  const handleSaveUserApis = async () => {
    if (!selectedUser) return;

    await withLoading(`saveUserApis_${selectedUser.username}`, async () => {
      try {
        const res = await fetch('/api/admin/user', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            targetUsername: selectedUser.username,
            action: 'updateUserApis',
            enabledApis: selectedApis,
          }),
        });

        if (!res.ok) {
          const data = await readJsonResponse<any>(res, '管理设置');
          throw new Error(data.error || `操作失败: ${res.status}`);
        }

        // 成功后刷新配置
        await refreshConfig();
        setShowConfigureApisModal(false);
        setSelectedUser(null);
        setSelectedApis([]);
      } catch (err) {
        showError(err instanceof Error ? err.message : '操作失败', showAlert);
        throw err;
      }
    });
  };

  // 通用请求函数
  const handleUserAction = async (
    action:
      | 'add'
      | 'ban'
      | 'unban'
      | 'setAdmin'
      | 'cancelAdmin'
      | 'changePassword'
      | 'deleteUser',
    targetUsername: string,
    targetPassword?: string,
    userGroup?: string
  ) => {
    try {
      const res = await fetch('/api/admin/user', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          targetUsername,
          ...(targetPassword ? { targetPassword } : {}),
          ...(userGroup ? { userGroup } : {}),
          action,
        }),
      });

      if (!res.ok) {
        const data = await readJsonResponse<any>(res, '管理设置');
        throw new Error(data.error || `操作失败: ${res.status}`);
      }

      // 成功后刷新配置和用户列表（refreshConfig 已经是 refreshConfigAndUsers）
      await refreshConfig();
    } catch (err) {
      showError(err instanceof Error ? err.message : '操作失败', showAlert);
    }
  };

  const handleConfirmDeleteUser = async () => {
    if (!deletingUser) return;

    await withLoading(`deleteUser_${deletingUser}`, async () => {
      try {
        await handleUserAction('deleteUser', deletingUser);
        setShowDeleteUserModal(false);
        setDeletingUser(null);
      } catch (err) {
        // 错误处理已在 handleUserAction 中处理
      }
    });
  };

  if (!config) {
    return (
      <div className='text-center text-gray-500 dark:text-gray-400'>
        加载中...
      </div>
    );
  }

  return (
    <div className='apex-admin-fields space-y-6'>
      <section aria-label='用户统计' className='apex-admin-config-group'>
        <div className='flex flex-wrap gap-x-8 gap-y-2 text-sm text-apex-muted'>
          <span>
            {trimmedUserSearch ? '匹配用户' : '总用户数'}{' '}
            <strong className='text-apex-text'>
              <AnimatedNumber
                value={usersV2 ? userTotal : displayUsers.length}
              />
            </strong>
          </span>
          <span>
            用户组{' '}
            <strong className='text-apex-text'>{userGroups.length}</strong>
          </span>
          <span>
            已启用视频源{' '}
            <strong className='text-apex-text'>
              {config.SourceConfig.filter((source) => !source.disabled).length}
            </strong>
          </span>
        </div>

        <p className='mt-3 text-sm text-apex-muted'>
          站长负责管理员任免与全站设置。管理员可维护普通用户、用户组与内容。用户仅能访问获准的功能和个人数据。
        </p>
        {role === 'owner' && pendingUsers > 0 && (
          <div className='admin-inline mt-3'>
            <span>
              检测到 {pendingUsers} 条旧账号记录，已迁移的账号可正常管理。
            </span>
            <ApexButton type='button' tone='surface' onClick={goToMigration}>
              查看迁移
            </ApexButton>
          </div>
        )}
      </section>

      <div role='group' aria-label='管理视图' className='flex flex-wrap gap-2'>
        {(['users', 'groups'] as const).map((key) => (
          <ApexButton
            key={key}
            type='button'
            size='sm'
            pull={false}
            data-admin-tab-trigger={key}
            aria-pressed={tab === key}
            tone={tab === key ? 'primary' : 'surface'}
            onClick={() => setTab(key)}
          >
            {key === 'users' ? '用户列表' : '用户组与权限'}
          </ApexButton>
        ))}
      </div>

      {/* 用户组管理 */}
      <div hidden={tab !== 'groups'} data-admin-tab='groups'>
        <p className='mb-4 text-sm text-apex-muted'>
          功能权限取所属组的并集。未分组的用户拥有全部功能权限。单独指定的视频源优先于用户组。
        </p>
        <div className='apex-admin-toolbar flex items-center justify-between mb-3'>
          <h4 className='text-sm font-medium text-gray-700 dark:text-gray-300'>
            用户组管理
          </h4>
          <ApexButton
            type='button'
            tone={showAddUserGroupForm ? 'surface' : 'primary'}
            size='sm'
            pull={false}
            onClick={() => {
              setShowAddUserGroupForm(!showAddUserGroupForm);
              if (showEditUserGroupForm) {
                setShowEditUserGroupForm(false);
                setEditingUserGroup(null);
              }
            }}
          >
            {showAddUserGroupForm ? '取消' : '添加用户组'}
          </ApexButton>
        </div>

        {/* 用户组列表 */}
        <div className='apex-admin-table-scroll border border-gray-200 dark:border-gray-700 rounded-lg max-h-[20rem] overflow-y-auto overflow-x-auto relative'>
          <table className='min-w-full divide-y divide-gray-200 dark:divide-gray-700'>
            <thead className='bg-gray-50 dark:bg-gray-900 sticky top-0 z-10'>
              <tr>
                <th className='px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider'>
                  用户组名称
                </th>
                <th className='px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider'>
                  可用视频源
                </th>
                <th className='px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider'>
                  功能权限
                </th>
                <th className='px-6 py-3 text-right text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider'>
                  操作
                </th>
              </tr>
            </thead>
            <tbody className='divide-y divide-gray-200 dark:divide-gray-700'>
              {userGroups.map((group) => (
                <tr
                  key={group.name}
                  className='hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors'
                >
                  <td className='px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900 dark:text-gray-100'>
                    {group.name}
                  </td>
                  <td className='px-6 py-4 whitespace-nowrap'>
                    <div className='flex items-center space-x-2'>
                      <span className='text-sm text-gray-900 dark:text-gray-100'>
                        {group.enabledApis && group.enabledApis.length > 0
                          ? `${group.enabledApis.length} 个源`
                          : '无限制'}
                      </span>
                    </div>
                  </td>
                  <td className='px-6 py-4 whitespace-nowrap'>
                    <span className='text-sm text-gray-900 dark:text-gray-100'>
                      {group.permissions && group.permissions.length > 0
                        ? `${group.permissions.length} 项`
                        : '无'}
                    </span>
                  </td>
                  <td className='px-6 py-4 whitespace-nowrap text-right text-sm font-medium space-x-2'>
                    <ApexButton
                      type='button'
                      tone='surface'
                      size='sm'
                      pull={false}
                      onClick={() => handleStartEditUserGroup(group)}
                      disabled={isLoading(`userGroup_edit_${group.name}`)}
                      className={adminBtnTone.compact}
                    >
                      编辑
                    </ApexButton>
                    <ApexButton
                      type='button'
                      tone='surface'
                      size='sm'
                      pull={false}
                      disabled={isLoading('previewGroup')}
                      onClick={() => handleDeleteUserGroup(group.name)}
                      className={`${adminBtnTone.compact} ${adminBtnTone.danger}`}
                    >
                      删除
                    </ApexButton>
                  </td>
                </tr>
              ))}
              {userGroups.length === 0 && (
                <tr>
                  <td
                    colSpan={4}
                    className='px-6 py-8 text-center text-sm text-gray-500 dark:text-gray-400'
                  >
                    暂无用户组，请添加用户组来管理用户权限
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 用户列表 */}
      <div hidden={tab !== 'users'} data-admin-tab='users'>
        <div className='mb-3 space-y-3'>
          <div className='flex items-center justify-between gap-3'>
            <h4 className='text-sm font-medium text-gray-700 dark:text-gray-300'>
              用户列表
            </h4>
            <ApexButton
              type='button'
              tone={showAddUserForm ? 'surface' : 'primary'}
              size='sm'
              pull={false}
              onClick={() => {
                setShowAddUserForm(!showAddUserForm);
                if (showChangePasswordForm) {
                  setShowChangePasswordForm(false);
                  setChangePasswordUser({ username: '', password: '' });
                }
              }}
            >
              {showAddUserForm ? '取消' : '添加用户'}
            </ApexButton>
          </div>
          <div className='flex w-full flex-wrap items-center justify-end gap-2'>
            {usersV2 && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  setSelectedUsers(new Set());
                  fetchUsersV2(1, trimmedUserSearch);
                }}
                className='ml-auto flex w-full min-w-0 items-center gap-2 sm:w-auto'
              >
                <div className='relative min-w-0 flex-1 sm:w-56 sm:flex-none'>
                  <Search className='absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-apex-muted' />
                  <input
                    type='text'
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    placeholder='按用户名搜索'
                    className='w-full pl-9 pr-3 py-1.5 text-sm border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-apex-accent focus:border-transparent'
                  />
                </div>
                {trimmedUserSearch && (
                  <ApexButton
                    type='button'
                    tone='surface'
                    size='sm'
                    iconOnly
                    pull={false}
                    onClick={() => {
                      setUserSearch('');
                      setSelectedUsers(new Set());
                      fetchUsersV2(1, '');
                    }}
                    disabled={userListLoading}
                    aria-label='清空搜索'
                    title='清空'
                    icon={<X className='h-4 w-4' aria-hidden='true' />}
                  />
                )}
                <ApexButton
                  type='submit'
                  tone='primary'
                  size='sm'
                  iconOnly
                  pull={false}
                  disabled={userListLoading}
                  aria-label='搜索用户'
                  title='搜索'
                  icon={<Search className='h-4 w-4' aria-hidden='true' />}
                />
              </form>
            )}
            {/* 批量操作按钮 */}
            {selectedUsers.size > 0 && (
              <>
                <div className='flex flex-col gap-2 sm:flex-row sm:items-center sm:space-x-3'>
                  <span className='text-sm text-gray-600 dark:text-gray-400'>
                    已选择 <AnimatedNumber value={selectedUsers.size} /> 个用户
                  </span>
                  <ApexButton
                    type='button'
                    tone='surface'
                    size='sm'
                    pull={false}
                    onClick={() => setShowBatchUserGroupModal(true)}
                  >
                    批量设置用户组
                  </ApexButton>
                </div>
                <div className='hidden sm:block w-px h-6 bg-gray-300 dark:bg-gray-600'></div>
              </>
            )}
          </div>
        </div>

        {/* 添加用户表单 */}
        {showAddUserForm && (
          <div className='mb-4 p-4 bg-gray-50 dark:bg-gray-900 rounded-lg border border-gray-200 dark:border-gray-700'>
            <div className='space-y-4'>
              <div className='grid grid-cols-1 sm:grid-cols-2 gap-4'>
                <input
                  type='text'
                  aria-label='用户名'
                  placeholder='用户名'
                  value={newUser.username}
                  onChange={(e) =>
                    setNewUser((prev) => ({
                      ...prev,
                      username: e.target.value,
                    }))
                  }
                  className='px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-apex-accent focus:border-transparent'
                />
                <input
                  type='password'
                  autoComplete='new-password'
                  aria-label='密码'
                  placeholder='密码'
                  value={newUser.password}
                  onChange={(e) =>
                    setNewUser((prev) => ({
                      ...prev,
                      password: e.target.value,
                    }))
                  }
                  className='px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-apex-accent focus:border-transparent'
                />
              </div>
              <div>
                <label
                  htmlFor='admin-add-user-group'
                  className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'
                >
                  用户组（可选）
                </label>
                <select
                  id='admin-add-user-group'
                  value={newUser.userGroup}
                  onChange={(e) =>
                    setNewUser((prev) => ({
                      ...prev,
                      userGroup: e.target.value,
                    }))
                  }
                  className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-apex-accent focus:border-transparent'
                >
                  <option value=''>无用户组（无限制）</option>
                  {userGroups.map((group) => (
                    <option key={group.name} value={group.name}>
                      {group.name} (
                      {group.enabledApis && group.enabledApis.length > 0
                        ? `${group.enabledApis.length} 个源`
                        : '无限制'}
                      )
                    </option>
                  ))}
                </select>
              </div>
              <div className='flex justify-end'>
                <ApexButton
                  type='button'
                  tone='primary'
                  size='md'
                  pull={false}
                  onClick={() => {
                    void Promise.resolve(handleAddUser()).catch(() => {});
                  }}
                  disabled={
                    !newUser.username ||
                    !newUser.password ||
                    isLoading('addUser')
                  }
                >
                  {isLoading('addUser') ? '添加中...' : '添加'}
                </ApexButton>
              </div>
            </div>
          </div>
        )}

        {/* 修改密码表单 */}
        {showChangePasswordForm && (
          <div className='mb-4 p-4 bg-blue-50 dark:bg-blue-900/20 rounded-lg border border-blue-200 dark:border-blue-700'>
            <h5 className='text-sm font-medium text-blue-800 dark:text-blue-300 mb-3'>
              修改用户密码
            </h5>
            <div className='flex flex-col sm:flex-row gap-4 sm:gap-3'>
              <input
                type='text'
                aria-label='用户名'
                placeholder='用户名'
                value={changePasswordUser.username}
                disabled
                className='flex-1 px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-gray-100 dark:bg-gray-700 text-gray-900 dark:text-gray-100 cursor-not-allowed'
              />
              <input
                type='password'
                autoComplete='new-password'
                aria-label='新密码'
                placeholder='新密码'
                value={changePasswordUser.password}
                onChange={(e) =>
                  setChangePasswordUser((prev) => ({
                    ...prev,
                    password: e.target.value,
                  }))
                }
                className='flex-1 px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-apex-accent focus:border-transparent'
              />
              <ApexButton
                type='button'
                tone='primary'
                size='md'
                pull={false}
                onClick={() => {
                  void Promise.resolve(handleChangePassword()).catch(() => {});
                }}
                disabled={
                  !changePasswordUser.password ||
                  isLoading(`changePassword_${changePasswordUser.username}`)
                }
                className='w-full sm:w-auto'
              >
                {isLoading(`changePassword_${changePasswordUser.username}`)
                  ? '修改中...'
                  : '修改密码'}
              </ApexButton>
              <ApexButton
                type='button'
                tone='surface'
                size='md'
                pull={false}
                onClick={() => {
                  setShowChangePasswordForm(false);
                  setChangePasswordUser({ username: '', password: '' });
                }}
                className='w-full sm:w-auto'
              >
                取消
              </ApexButton>
            </div>
          </div>
        )}

        {/* 用户列表 */}
        <div className='relative'>
          <div
            className='apex-admin-table-scroll border border-gray-200 dark:border-gray-700 rounded-lg max-h-[28rem] overflow-y-auto overflow-x-auto relative'
            data-table='user-list'
          >
            <table className='min-w-full divide-y divide-gray-200 dark:divide-gray-700'>
              <thead className='bg-gray-50 dark:bg-gray-900 sticky top-0 z-10'>
                <tr>
                  <th className='w-4' />
                  <th className='w-10 px-1 py-3 text-center'>
                    {(() => {
                      // 检查是否有权限操作任何用户
                      const hasAnyPermission = selectableNames.length > 0;
                      return hasAnyPermission ? (
                        <input
                          type='checkbox'
                          aria-label='选择本页所有可操作用户'
                          checked={selectAllUsers}
                          onChange={(e) =>
                            handleSelectAllUsers(e.target.checked)
                          }
                          className='w-4 h-4 text-blue-600 bg-gray-100 border-gray-300 rounded focus:ring-apex-accent dark:focus:ring-apex-accent dark:ring-offset-gray-800 focus:ring-2 dark:bg-gray-700 dark:border-gray-600'
                        />
                      ) : (
                        <div className='w-4 h-4' />
                      );
                    })()}
                  </th>
                  <th
                    scope='col'
                    className='px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider'
                  >
                    用户名
                  </th>
                  <th
                    scope='col'
                    className='px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider'
                  >
                    角色
                  </th>
                  <th
                    scope='col'
                    className='px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider'
                  >
                    状态
                  </th>
                  <th
                    scope='col'
                    className='px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider'
                  >
                    用户组
                  </th>
                  <th
                    scope='col'
                    className='px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider'
                  >
                    采集源权限
                  </th>
                  <th
                    scope='col'
                    className='px-6 py-3 text-right text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider'
                  >
                    操作
                  </th>
                </tr>
              </thead>
              {/* 按规则排序用户：自己 -> 站长(若非自己) -> 管理员 -> 其他 */}
              {(() => {
                // 如果正在加载，显示加载状态
                if (userListLoading) {
                  return (
                    <tbody>
                      <tr>
                        <td
                          colSpan={8}
                          className='px-6 py-8 text-center text-gray-500 dark:text-gray-400'
                        >
                          加载中...
                        </td>
                      </tr>
                    </tbody>
                  );
                }

                const sortedUsers = [...displayUsers].sort((a, b) => {
                  type UserInfo = (typeof displayUsers)[number];
                  const priority = (u: UserInfo) => {
                    if (u.username === currentUsername) return 0;
                    if (u.role === 'owner') return 1;
                    if (u.role === 'admin') return 2;
                    return 3;
                  };
                  return priority(a) - priority(b);
                });
                if (sortedUsers.length === 0) {
                  return (
                    <tbody>
                      <tr>
                        <td
                          colSpan={8}
                          className='px-6 py-8 text-center text-gray-500 dark:text-gray-400'
                        >
                          {trimmedUserSearch
                            ? `未找到用户名包含“${trimmedUserSearch}”的用户`
                            : '暂无用户'}
                        </td>
                      </tr>
                    </tbody>
                  );
                }

                return (
                  <tbody className='divide-y divide-gray-200 dark:divide-gray-700'>
                    {sortedUsers.map((user) => {
                      // 修改密码权限：站长可修改管理员和普通用户密码，管理员可修改普通用户和自己的密码，但任何人都不能修改站长密码
                      const canChangePassword =
                        user.role !== 'owner' && // 不能修改站长密码
                        (role === 'owner' || // 站长可以修改管理员和普通用户密码
                          (role === 'admin' &&
                            (user.role === 'user' ||
                              user.username === currentUsername))); // 管理员可以修改普通用户和自己的密码

                      // 删除用户权限：站长可删除除自己外的所有用户，管理员仅可删除普通用户
                      const canDeleteUser =
                        user.username !== currentUsername &&
                        user.role !== 'owner' &&
                        (role === 'owner' || // 站长可以删除除自己外的所有用户
                          (role === 'admin' && user.role === 'user')); // 管理员仅可删除普通用户

                      // 其他操作权限：不能操作自己，站长可操作所有用户，管理员可操作普通用户
                      const canOperate =
                        user.username !== currentUsername &&
                        user.role !== 'owner' &&
                        (role === 'owner' ||
                          (role === 'admin' && user.role === 'user'));

                      // 查看设备权限：站长可查看所有用户，管理员可查看普通用户和自己
                      const canViewDevices =
                        role === 'owner' ||
                        (role === 'admin' &&
                          (user.role === 'user' ||
                            user.username === currentUsername));
                      return (
                        <Fragment key={user.username}>
                          <tr className='hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors'>
                            <td className='w-4' />
                            <td className='w-10 px-1 py-3 text-center'>
                              {canOperate ? (
                                <input
                                  type='checkbox'
                                  aria-label={'选择 ' + user.username}
                                  checked={selectedUsers.has(user.username)}
                                  onChange={(e) =>
                                    handleSelectUser(
                                      user.username,
                                      e.target.checked
                                    )
                                  }
                                  className='w-4 h-4 text-blue-600 bg-gray-100 border-gray-300 rounded focus:ring-apex-accent dark:focus:ring-apex-accent dark:ring-offset-gray-800 focus:ring-2 dark:bg-gray-700 dark:border-gray-600'
                                />
                              ) : (
                                <div className='w-4 h-4' />
                              )}
                            </td>
                            <td className='px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900 dark:text-gray-100'>
                              <div className='flex items-center gap-2'>
                                <span>{user.username}</span>
                                {user.oidcSub && (
                                  <span className='px-2 py-0.5 text-xs rounded-full bg-blue-100 dark:bg-blue-900/20 text-blue-800 dark:text-blue-300'>
                                    OIDC
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className='px-6 py-4 whitespace-nowrap'>
                              <span
                                className={`px-2 py-1 text-xs rounded-full ${
                                  user.role === 'owner'
                                    ? 'bg-yellow-100 dark:bg-yellow-900/20 text-yellow-800 dark:text-yellow-300'
                                    : user.role === 'admin'
                                      ? 'bg-apex-selected dark:bg-apex-selected/20 text-apex-accent-on-soft dark:text-apex-accent-on-soft'
                                      : 'bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-300'
                                }`}
                              >
                                {user.role === 'owner'
                                  ? '站长'
                                  : user.role === 'admin'
                                    ? '管理员'
                                    : '普通用户'}
                              </span>
                            </td>
                            <td className='px-6 py-4 whitespace-nowrap'>
                              <span
                                className={`px-2 py-1 text-xs rounded-full ${
                                  !user.banned
                                    ? 'bg-green-100 dark:bg-green-900/20 text-green-800 dark:text-green-300'
                                    : 'bg-red-100 dark:bg-red-900/20 text-red-800 dark:text-red-300'
                                }`}
                              >
                                {!user.banned ? '正常' : '已封禁'}
                              </span>
                            </td>
                            <td className='px-6 py-4 whitespace-nowrap'>
                              <div className='flex items-center space-x-2'>
                                <span className='text-sm text-gray-900 dark:text-gray-100'>
                                  {user.tags && user.tags.length > 0
                                    ? user.tags.join(', ')
                                    : '无用户组'}
                                </span>
                                {/* 配置用户组按钮 */}
                                {(role === 'owner' ||
                                  (role === 'admin' &&
                                    (user.role === 'user' ||
                                      user.username === currentUsername))) && (
                                  <ApexButton
                                    type='button'
                                    tone='surface'
                                    size='sm'
                                    pull={false}
                                    onClick={() =>
                                      handleConfigureUserGroup(user)
                                    }
                                    className={adminBtnTone.compact}
                                  >
                                    配置
                                  </ApexButton>
                                )}
                              </div>
                            </td>
                            <td className='px-6 py-4 whitespace-nowrap'>
                              <div className='flex items-center space-x-2'>
                                <span className='text-sm text-gray-900 dark:text-gray-100'>
                                  {user.enabledApis &&
                                  user.enabledApis.length > 0
                                    ? `${user.enabledApis.length} 个源`
                                    : '无限制'}
                                </span>
                                {/* 配置采集源权限按钮 */}
                                {(role === 'owner' ||
                                  (role === 'admin' &&
                                    (user.role === 'user' ||
                                      user.username === currentUsername))) && (
                                  <ApexButton
                                    type='button'
                                    tone='surface'
                                    size='sm'
                                    pull={false}
                                    onClick={() =>
                                      handleConfigureUserApis(user)
                                    }
                                    className={adminBtnTone.compact}
                                  >
                                    配置
                                  </ApexButton>
                                )}
                              </div>
                            </td>
                            <td className='px-6 py-4 whitespace-nowrap text-right text-sm font-medium space-x-2'>
                              {canViewDevices && (
                                <ApexButton
                                  type='button'
                                  size='sm'
                                  tone='surface'
                                  pull={false}
                                  className={adminBtnTone.compact}
                                  aria-expanded={previewName === user.username}
                                  onClick={() =>
                                    setPreviewName(
                                      previewName === user.username
                                        ? null
                                        : user.username
                                    )
                                  }
                                >
                                  {previewName === user.username
                                    ? '收起权限'
                                    : '权限预览'}
                                </ApexButton>
                              )}
                              {/* 查看设备按钮 */}
                              {canViewDevices && (
                                <ApexButton
                                  type='button'
                                  tone='surface'
                                  size='sm'
                                  pull={false}
                                  onClick={() =>
                                    handleViewUserDevices(user.username)
                                  }
                                  className={adminBtnTone.compact}
                                >
                                  查看设备
                                </ApexButton>
                              )}
                              {/* 修改密码按钮 */}
                              {canChangePassword && (
                                <ApexButton
                                  type='button'
                                  tone='surface'
                                  size='sm'
                                  pull={false}
                                  onClick={() =>
                                    handleShowChangePasswordForm(user.username)
                                  }
                                  className={adminBtnTone.compact}
                                >
                                  修改密码
                                </ApexButton>
                              )}
                              {canOperate && (
                                <>
                                  {/* 其他操作按钮 */}
                                  {role === 'owner' && user.role === 'user' && (
                                    <ApexButton
                                      type='button'
                                      tone='surface'
                                      size='sm'
                                      pull={false}
                                      onClick={() =>
                                        handleSetAdmin(user.username)
                                      }
                                      disabled={isLoading(
                                        `setAdmin_${user.username}`
                                      )}
                                      className={adminBtnTone.compact}
                                    >
                                      设为管理员
                                    </ApexButton>
                                  )}
                                  {role === 'owner' &&
                                    user.role === 'admin' && (
                                      <ApexButton
                                        type='button'
                                        tone='surface'
                                        size='sm'
                                        pull={false}
                                        onClick={() =>
                                          handleRemoveAdmin(user.username)
                                        }
                                        disabled={isLoading(
                                          `removeAdmin_${user.username}`
                                        )}
                                        className={adminBtnTone.compact}
                                      >
                                        取消管理员
                                      </ApexButton>
                                    )}
                                  {user.role !== 'owner' &&
                                    (!user.banned ? (
                                      <ApexButton
                                        type='button'
                                        tone='surface'
                                        size='sm'
                                        pull={false}
                                        onClick={() =>
                                          handleBanUser(user.username)
                                        }
                                        disabled={isLoading(
                                          `banUser_${user.username}`
                                        )}
                                        className={`${adminBtnTone.compact} ${adminBtnTone.danger}`}
                                      >
                                        封禁
                                      </ApexButton>
                                    ) : (
                                      <ApexButton
                                        type='button'
                                        tone='surface'
                                        size='sm'
                                        pull={false}
                                        onClick={() =>
                                          handleUnbanUser(user.username)
                                        }
                                        disabled={isLoading(
                                          `unbanUser_${user.username}`
                                        )}
                                        className={`${adminBtnTone.compact} ${adminBtnTone.success}`}
                                      >
                                        解封
                                      </ApexButton>
                                    ))}
                                </>
                              )}
                              {/* 删除用户按钮 - 放在最后，使用更明显的红色样式 */}
                              {canDeleteUser && (
                                <ApexButton
                                  type='button'
                                  tone='surface'
                                  size='sm'
                                  pull={false}
                                  onClick={() =>
                                    handleDeleteUser(user.username)
                                  }
                                  className={`${adminBtnTone.compact} ${adminBtnTone.danger}`}
                                >
                                  删除用户
                                </ApexButton>
                              )}
                            </td>
                          </tr>
                          {canViewDevices && previewName === user.username && (
                            <tr>
                              <td colSpan={8} className='px-6 py-4 text-sm'>
                                <PermissionPreview
                                  config={config}
                                  user={user}
                                />
                              </td>
                            </tr>
                          )}
                        </Fragment>
                      );
                    })}
                  </tbody>
                );
              })()}
            </table>
          </div>

          {/* 用户列表分页 */}
          {usersV2 && userTotalPages > 1 && (
            <div className='mt-4 flex flex-wrap items-center justify-between gap-3 px-4'>
              <NumberFlowGroup>
                <div className='text-sm text-gray-600 dark:text-gray-400'>
                  {trimmedUserSearch ? (
                    <>
                      搜索结果 <AnimatedNumber value={userTotal} /> 个用户
                    </>
                  ) : (
                    <>
                      共 <AnimatedNumber value={userTotal} /> 个用户
                    </>
                  )}
                  ，第 <AnimatedNumber value={userPage} /> /{' '}
                  <AnimatedNumber value={userTotalPages} /> 页
                </div>
              </NumberFlowGroup>
              <div className='flex items-center space-x-2'>
                <ApexButton
                  type='button'
                  tone='surface'
                  size='sm'
                  pull={false}
                  onClick={() => fetchUsersV2(1, trimmedUserSearch)}
                  disabled={userPage === 1}
                  className={adminBtnTone.compact}
                >
                  首页
                </ApexButton>
                <ApexButton
                  type='button'
                  tone='surface'
                  size='sm'
                  pull={false}
                  onClick={() => fetchUsersV2(userPage - 1, trimmedUserSearch)}
                  disabled={userPage === 1}
                  className={adminBtnTone.compact}
                >
                  上一页
                </ApexButton>
                <ApexButton
                  type='button'
                  tone='surface'
                  size='sm'
                  pull={false}
                  onClick={() => fetchUsersV2(userPage + 1, trimmedUserSearch)}
                  disabled={userPage === userTotalPages}
                  className={adminBtnTone.compact}
                >
                  下一页
                </ApexButton>
                <ApexButton
                  type='button'
                  tone='surface'
                  size='sm'
                  pull={false}
                  onClick={() =>
                    fetchUsersV2(userTotalPages, trimmedUserSearch)
                  }
                  disabled={userPage === userTotalPages}
                  className={adminBtnTone.compact}
                >
                  末页
                </ApexButton>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* 查看用户设备弹窗 */}
      {showUserDevicesModal &&
        selectedDeviceUsername &&
        createPortal(
          <div
            className='ptv-scrim-in ptv-modal-scrim apex-admin-overlay fixed inset-0 z-[10000] flex items-center justify-center p-4'
            onClick={() => {
              setShowUserDevicesModal(false);
              setSelectedDeviceUsername(null);
              setUserDevices([]);
            }}
            onTouchMove={(e) => e.preventDefault()}
            onWheel={(e) => e.preventDefault()}
            style={{ touchAction: 'none' }}
          >
            <div
              className='apex-admin-dialog-shell ptv-modal-surface ptv-modal-in rounded-xl max-w-2xl w-full max-h-[85dvh] overflow-hidden flex flex-col'
              onClick={(e) => e.stopPropagation()}
              onTouchMove={(e) => e.stopPropagation()}
              onWheel={(e) => e.stopPropagation()}
              style={{ touchAction: 'auto' }}
            >
              <div className='shrink-0 p-6 border-b border-gray-200 dark:border-gray-700 flex items-center justify-between gap-3'>
                <div>
                  <h3 className='text-xl font-semibold text-gray-900 dark:text-gray-100'>
                    用户设备 - {selectedDeviceUsername}
                  </h3>
                  <p className='mt-1 text-sm text-gray-500 dark:text-gray-400'>
                    查看该用户当前仍有效的登录设备
                  </p>
                </div>
                <button
                  type='button'
                  aria-label='关闭'
                  onClick={() => {
                    setShowUserDevicesModal(false);
                    setSelectedDeviceUsername(null);
                    setUserDevices([]);
                  }}
                  className='min-w-11 min-h-11 inline-flex items-center justify-center rounded-lg text-apex-muted hover:text-apex-text hover:bg-apex-soft transition-colors'
                >
                  <X size={24} />
                </button>
              </div>

              <div className='min-h-0 flex-1 overflow-y-auto overscroll-contain p-6'>
                {userDevicesLoading ? (
                  <div className='space-y-3'>
                    {[1, 2, 3].map((i) => (
                      <div
                        key={i}
                        className='h-20 bg-gray-200 dark:bg-gray-700 rounded-lg animate-pulse'
                      />
                    ))}
                    <div className='text-center text-sm text-gray-500 dark:text-gray-400'>
                      加载中...
                    </div>
                  </div>
                ) : userDevices.length === 0 ? (
                  <div className='text-center py-10'>
                    <Monitor className='w-12 h-12 mx-auto text-apex-muted mb-3' />
                    <p className='text-sm text-gray-500 dark:text-gray-400'>
                      暂无登录设备
                    </p>
                  </div>
                ) : (
                  <div className='space-y-3'>
                    {userDevices
                      .slice()
                      .sort((a, b) => b.lastUsed - a.lastUsed)
                      .map((device) => {
                        const DeviceIcon = getDeviceIcon(device.deviceInfo);
                        return (
                          <div
                            key={device.tokenId}
                            className={`p-4 rounded-lg border ${
                              device.isCurrent
                                ? 'bg-yellow-50 dark:bg-yellow-900/20 border-yellow-300 dark:border-yellow-700'
                                : 'bg-gray-50 dark:bg-gray-900/40 border-gray-200 dark:border-gray-700'
                            }`}
                          >
                            <div className='flex items-start gap-3'>
                              <DeviceIcon className='w-5 h-5 mt-0.5 text-gray-600 dark:text-gray-400 flex-shrink-0' />
                              <div className='min-w-0 flex-1'>
                                <div className='flex items-center gap-2'>
                                  <div className='text-sm font-medium text-gray-900 dark:text-gray-100 break-all'>
                                    {device.deviceInfo || '未知设备'}
                                  </div>
                                  {device.isCurrent && (
                                    <span className='px-2 py-0.5 text-xs font-medium bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300 rounded-full whitespace-nowrap'>
                                      当前设备
                                    </span>
                                  )}
                                </div>
                                <div className='mt-2 grid grid-cols-1 sm:grid-cols-2 gap-1 text-xs text-gray-500 dark:text-gray-400'>
                                  <div>
                                    登录时间:{' '}
                                    {new Date(device.createdAt).toLocaleString(
                                      'zh-CN'
                                    )}
                                  </div>
                                  <div>
                                    最后活跃:{' '}
                                    {new Date(device.lastUsed).toLocaleString(
                                      'zh-CN'
                                    )}
                                  </div>
                                  <div>
                                    过期时间:{' '}
                                    {new Date(device.expiresAt).toLocaleString(
                                      'zh-CN'
                                    )}
                                  </div>
                                </div>
                              </div>
                              {!device.isCurrent && (
                                <ApexButton
                                  type='button'
                                  tone='surface'
                                  size='sm'
                                  pull={false}
                                  onClick={() =>
                                    handleRevokeUserDevice(device.tokenId)
                                  }
                                  disabled={
                                    revokingUserDevice === device.tokenId
                                  }
                                  className={`ml-2 ${adminBtnTone.compact} ${adminBtnTone.danger}`}
                                >
                                  {revokingUserDevice === device.tokenId
                                    ? '登出中...'
                                    : '登出'}
                                </ApexButton>
                              )}
                            </div>
                          </div>
                        );
                      })}
                  </div>
                )}
              </div>

              <div className='p-6 border-t border-gray-200 dark:border-gray-700 flex justify-end'>
                <ApexButton
                  type='button'
                  tone='surface'
                  size='md'
                  pull={false}
                  onClick={() => {
                    setShowUserDevicesModal(false);
                    setSelectedDeviceUsername(null);
                    setUserDevices([]);
                  }}
                >
                  关闭
                </ApexButton>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* 配置用户采集源权限弹窗 */}
      {showConfigureApisModal &&
        selectedUser &&
        createPortal(
          <div
            className='ptv-scrim-in ptv-modal-scrim apex-admin-overlay fixed inset-0 z-[10000] flex items-center justify-center p-4'
            onClick={() => {
              setShowConfigureApisModal(false);
              setSelectedUser(null);
              setSelectedApis([]);
            }}
          >
            <div
              className='apex-admin-dialog-shell ptv-modal-surface ptv-modal-in rounded-xl max-w-4xl w-full max-h-[85dvh] flex flex-col overflow-hidden'
              onClick={(e) => e.stopPropagation()}
            >
              <div className='shrink-0 flex items-center justify-between gap-3 px-6 py-4 border-b border-gray-200 dark:border-gray-700'>
                <h3 className='text-xl font-semibold text-gray-900 dark:text-gray-100'>
                  配置用户采集源权限 - {selectedUser.username}
                </h3>
                <button
                  type='button'
                  aria-label='关闭'
                  onClick={() => {
                    setShowConfigureApisModal(false);
                    setSelectedUser(null);
                    setSelectedApis([]);
                  }}
                  className='min-w-11 min-h-11 inline-flex items-center justify-center rounded-lg text-apex-muted hover:text-apex-text hover:bg-apex-soft transition-colors'
                >
                  <svg
                    className='w-6 h-6'
                    fill='none'
                    stroke='currentColor'
                    viewBox='0 0 24 24'
                  >
                    <path
                      strokeLinecap='round'
                      strokeLinejoin='round'
                      strokeWidth={2}
                      d='M6 18L18 6M6 6l12 12'
                    />
                  </svg>
                </button>
              </div>

              <div className='min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 py-5'>
                <div className='mb-6'>
                  <div className='bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 rounded-lg p-4'>
                    <div className='flex items-center space-x-2 mb-2'>
                      <svg
                        className='w-5 h-5 text-blue-600 dark:text-blue-400'
                        fill='none'
                        stroke='currentColor'
                        viewBox='0 0 24 24'
                      >
                        <path
                          strokeLinecap='round'
                          strokeLinejoin='round'
                          strokeWidth={2}
                          d='M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z'
                        />
                      </svg>
                      <span className='text-sm font-medium text-blue-800 dark:text-blue-300'>
                        配置说明
                      </span>
                    </div>
                    <p className='text-sm text-blue-700 dark:text-blue-400 mt-1'>
                      提示：全不选为无限制，选中的采集源将限制用户只能访问这些源
                    </p>
                  </div>
                </div>

                {/* 采集源选择 - 多列布局 */}
                <div className='mb-6'>
                  <h4 className='text-sm font-medium text-gray-700 dark:text-gray-300 mb-4'>
                    选择可用的采集源：
                  </h4>
                  <div className='grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4'>
                    {config?.SourceConfig?.map((source) => (
                      <label
                        key={source.key}
                        className='flex items-center space-x-3 p-3 border border-gray-200 dark:border-gray-700 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-800 cursor-pointer transition-colors'
                      >
                        <input
                          type='checkbox'
                          checked={selectedApis.includes(source.key)}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setSelectedApis([...selectedApis, source.key]);
                            } else {
                              setSelectedApis(
                                selectedApis.filter((api) => api !== source.key)
                              );
                            }
                          }}
                          className='rounded border-gray-300 text-blue-600 focus:ring-apex-accent dark:border-gray-600 dark:bg-gray-700'
                        />
                        <div className='flex-1 min-w-0'>
                          <div className='text-sm font-medium text-gray-900 dark:text-gray-100 truncate'>
                            {source.name}
                          </div>
                          {source.api && (
                            <div className='text-xs text-gray-500 dark:text-gray-400 truncate'>
                              {extractDomain(source.api)}
                            </div>
                          )}
                        </div>
                      </label>
                    ))}
                  </div>
                </div>

                {/* 快速操作按钮 */}
                <div className='flex flex-wrap items-center justify-between p-4 bg-gray-50 dark:bg-gray-900 rounded-lg'>
                  <div className='flex space-x-2'>
                    <ApexButton
                      type='button'
                      tone='surface'
                      size='sm'
                      pull={false}
                      onClick={() => setSelectedApis([])}
                      className={adminBtnTone.compact}
                    >
                      全不选（无限制）
                    </ApexButton>
                    <ApexButton
                      type='button'
                      tone='surface'
                      size='sm'
                      pull={false}
                      onClick={() => {
                        const allApis =
                          config?.SourceConfig?.filter(
                            (source) => !source.disabled
                          ).map((s) => s.key) || [];
                        setSelectedApis(allApis);
                      }}
                      className={adminBtnTone.compact}
                    >
                      全选
                    </ApexButton>
                  </div>
                  <div className='text-sm text-gray-600 dark:text-gray-400'>
                    已选择：
                    <span className='font-medium text-blue-600 dark:text-blue-400'>
                      {selectedApis.length > 0
                        ? `${selectedApis.length} 个源`
                        : '无限制'}
                    </span>
                  </div>
                </div>
              </div>

              {/* 操作按钮 */}
              <div className='shrink-0 flex justify-end space-x-3 px-6 py-4 border-t border-gray-200 dark:border-gray-700'>
                <ApexButton
                  type='button'
                  tone='surface'
                  size='md'
                  pull={false}
                  onClick={() => {
                    setShowConfigureApisModal(false);
                    setSelectedUser(null);
                    setSelectedApis([]);
                  }}
                >
                  取消
                </ApexButton>
                <ApexButton
                  type='button'
                  tone='primary'
                  size='md'
                  pull={false}
                  onClick={() => {
                    void Promise.resolve(handleSaveUserApis()).catch(() => {});
                  }}
                  disabled={isLoading(`saveUserApis_${selectedUser?.username}`)}
                >
                  {isLoading(`saveUserApis_${selectedUser?.username}`)
                    ? '配置中...'
                    : '确认配置'}
                </ApexButton>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* 添加用户组弹窗 */}
      {showAddUserGroupForm &&
        createPortal(
          <div
            className='ptv-scrim-in ptv-modal-scrim apex-admin-overlay fixed inset-0 z-[10000] flex items-center justify-center p-4'
            onClick={() => {
              setShowAddUserGroupForm(false);
              setNewUserGroup({
                name: '',
                enabledApis: [],
                permissions: [...DEFAULT_GROUP_PERMISSIONS],
              });
            }}
          >
            <div
              className='apex-admin-dialog-shell ptv-modal-surface ptv-modal-in rounded-xl max-w-4xl w-full max-h-[85dvh] flex flex-col overflow-hidden'
              onClick={(e) => e.stopPropagation()}
            >
              <div className='shrink-0 flex items-center justify-between gap-3 px-6 py-4 border-b border-gray-200 dark:border-gray-700'>
                <h3 className='text-xl font-semibold text-gray-900 dark:text-gray-100'>
                  添加新用户组
                </h3>
                <button
                  type='button'
                  aria-label='关闭'
                  onClick={() => {
                    setShowAddUserGroupForm(false);
                    setNewUserGroup({
                      name: '',
                      enabledApis: [],
                      permissions: [...DEFAULT_GROUP_PERMISSIONS],
                    });
                  }}
                  className='min-w-11 min-h-11 inline-flex items-center justify-center rounded-lg text-apex-muted hover:text-apex-text hover:bg-apex-soft transition-colors'
                >
                  <svg
                    className='w-6 h-6'
                    fill='none'
                    stroke='currentColor'
                    viewBox='0 0 24 24'
                  >
                    <path
                      strokeLinecap='round'
                      strokeLinejoin='round'
                      strokeWidth={2}
                      d='M6 18L18 6M6 6l12 12'
                    />
                  </svg>
                </button>
              </div>

              <div className='min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 py-5 space-y-6'>
                {/* 用户组名称 */}
                <div>
                  <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
                    用户组名称
                  </label>
                  <input
                    type='text'
                    placeholder='请输入用户组名称'
                    value={newUserGroup.name}
                    onChange={(e) =>
                      setNewUserGroup((prev) => ({
                        ...prev,
                        name: e.target.value,
                      }))
                    }
                    className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-apex-accent focus:border-transparent'
                  />
                </div>

                <div>
                  <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-4'>
                    功能权限
                  </label>
                  <div className='grid grid-cols-1 md:grid-cols-2 gap-3'>
                    {FEATURE_PERMISSION_OPTIONS.map((permission) => (
                      <label
                        key={permission.key}
                        className='flex items-start space-x-3 p-3 border border-gray-200 dark:border-gray-700 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-800 cursor-pointer transition-colors'
                      >
                        <input
                          type='checkbox'
                          checked={newUserGroup.permissions.includes(
                            permission.key
                          )}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setNewUserGroup((prev) => ({
                                ...prev,
                                permissions: [
                                  ...prev.permissions,
                                  permission.key,
                                ],
                              }));
                            } else {
                              setNewUserGroup((prev) => ({
                                ...prev,
                                permissions: prev.permissions.filter(
                                  (item) => item !== permission.key
                                ),
                              }));
                            }
                          }}
                          className='mt-0.5 rounded border-gray-300 text-blue-600 focus:ring-apex-accent dark:border-gray-600 dark:bg-gray-700'
                        />
                        <div className='flex-1 min-w-0'>
                          <div className='text-sm font-medium text-gray-900 dark:text-gray-100'>
                            {permission.label}
                          </div>
                          <div className='text-xs text-gray-500 dark:text-gray-400'>
                            {permission.description}
                          </div>
                        </div>
                      </label>
                    ))}
                  </div>
                  <div className='mt-4 flex space-x-2'>
                    <ApexButton
                      type='button'
                      tone='surface'
                      size='sm'
                      pull={false}
                      onClick={() =>
                        setNewUserGroup((prev) => ({
                          ...prev,
                          permissions: [],
                        }))
                      }
                      className={adminBtnTone.compact}
                    >
                      全不选
                    </ApexButton>
                    <ApexButton
                      type='button'
                      tone='surface'
                      size='sm'
                      pull={false}
                      onClick={() =>
                        setNewUserGroup((prev) => ({
                          ...prev,
                          permissions: [...DEFAULT_GROUP_PERMISSIONS],
                        }))
                      }
                      className={adminBtnTone.compact}
                    >
                      全选
                    </ApexButton>
                  </div>
                </div>

                {/* 可用视频源 */}
                <div>
                  <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-4'>
                    可用视频源
                  </label>
                  <div className='grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3'>
                    {config?.SourceConfig?.map((source) => (
                      <label
                        key={source.key}
                        className='flex items-center space-x-3 p-3 border border-gray-200 dark:border-gray-700 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-800 cursor-pointer transition-colors'
                      >
                        <input
                          type='checkbox'
                          checked={newUserGroup.enabledApis.includes(
                            source.key
                          )}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setNewUserGroup((prev) => ({
                                ...prev,
                                enabledApis: [...prev.enabledApis, source.key],
                              }));
                            } else {
                              setNewUserGroup((prev) => ({
                                ...prev,
                                enabledApis: prev.enabledApis.filter(
                                  (api) => api !== source.key
                                ),
                              }));
                            }
                          }}
                          className='rounded border-gray-300 text-blue-600 focus:ring-apex-accent dark:border-gray-600 dark:bg-gray-700'
                        />
                        <div className='flex-1 min-w-0'>
                          <div className='text-sm font-medium text-gray-900 dark:text-gray-100 truncate'>
                            {source.name}
                          </div>
                          {source.api && (
                            <div className='text-xs text-gray-500 dark:text-gray-400 truncate'>
                              {extractDomain(source.api)}
                            </div>
                          )}
                        </div>
                      </label>
                    ))}
                  </div>

                  {/* 快速操作按钮 */}
                  <div className='mt-4 flex space-x-2'>
                    <ApexButton
                      type='button'
                      tone='surface'
                      size='sm'
                      pull={false}
                      onClick={() =>
                        setNewUserGroup((prev) => ({
                          ...prev,
                          enabledApis: [],
                        }))
                      }
                      className={adminBtnTone.compact}
                    >
                      全不选（无限制）
                    </ApexButton>
                    <ApexButton
                      type='button'
                      tone='surface'
                      size='sm'
                      pull={false}
                      onClick={() => {
                        const allApis =
                          config?.SourceConfig?.filter(
                            (source) => !source.disabled
                          ).map((s) => s.key) || [];
                        setNewUserGroup((prev) => ({
                          ...prev,
                          enabledApis: allApis,
                        }));
                      }}
                      className={adminBtnTone.compact}
                    >
                      全选
                    </ApexButton>
                  </div>
                </div>
              </div>

              {/* 操作按钮 */}
              <div className='shrink-0 flex justify-end space-x-3 px-6 py-4 border-t border-gray-200 dark:border-gray-700'>
                <ApexButton
                  type='button'
                  tone='surface'
                  size='md'
                  pull={false}
                  onClick={() => {
                    setShowAddUserGroupForm(false);
                    setNewUserGroup({
                      name: '',
                      enabledApis: [],
                      permissions: [...DEFAULT_GROUP_PERMISSIONS],
                    });
                  }}
                >
                  取消
                </ApexButton>
                <ApexButton
                  type='button'
                  tone='primary'
                  size='md'
                  pull={false}
                  onClick={() => {
                    void Promise.resolve(handleAddUserGroup()).catch(() => {});
                  }}
                  disabled={
                    !newUserGroup.name.trim() || isLoading('userGroup_add_new')
                  }
                >
                  {isLoading('userGroup_add_new') ? '添加中...' : '添加用户组'}
                </ApexButton>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* 编辑用户组弹窗 */}
      {showEditUserGroupForm &&
        editingUserGroup &&
        createPortal(
          <div
            className='ptv-scrim-in ptv-modal-scrim apex-admin-overlay fixed inset-0 z-[10000] flex items-center justify-center p-4'
            onClick={() => {
              setShowEditUserGroupForm(false);
              setEditingUserGroup(null);
            }}
          >
            <div
              className='apex-admin-dialog-shell ptv-modal-surface ptv-modal-in rounded-xl max-w-4xl w-full max-h-[85dvh] flex flex-col overflow-hidden'
              onClick={(e) => e.stopPropagation()}
            >
              <div className='shrink-0 flex items-center justify-between gap-3 px-6 py-4 border-b border-gray-200 dark:border-gray-700'>
                <h3 className='text-xl font-semibold text-gray-900 dark:text-gray-100'>
                  编辑用户组 - {editingUserGroup.name}
                </h3>
                <button
                  type='button'
                  aria-label='关闭'
                  onClick={() => {
                    setShowEditUserGroupForm(false);
                    setEditingUserGroup(null);
                  }}
                  className='min-w-11 min-h-11 inline-flex items-center justify-center rounded-lg text-apex-muted hover:text-apex-text hover:bg-apex-soft transition-colors'
                >
                  <svg
                    className='w-6 h-6'
                    fill='none'
                    stroke='currentColor'
                    viewBox='0 0 24 24'
                  >
                    <path
                      strokeLinecap='round'
                      strokeLinejoin='round'
                      strokeWidth={2}
                      d='M6 18L18 6M6 6l12 12'
                    />
                  </svg>
                </button>
              </div>

              <div className='min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 py-5 space-y-6'>
                {/* 可用视频源 */}
                <div>
                  <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-4'>
                    可用视频源
                  </label>
                  <div className='grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3'>
                    {config?.SourceConfig?.map((source) => (
                      <label
                        key={source.key}
                        className='flex items-center space-x-3 p-3 border border-gray-200 dark:border-gray-700 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-800 cursor-pointer transition-colors'
                      >
                        <input
                          type='checkbox'
                          checked={editingUserGroup.enabledApis.includes(
                            source.key
                          )}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setEditingUserGroup((prev) =>
                                prev
                                  ? {
                                      ...prev,
                                      enabledApis: [
                                        ...prev.enabledApis,
                                        source.key,
                                      ],
                                    }
                                  : null
                              );
                            } else {
                              setEditingUserGroup((prev) =>
                                prev
                                  ? {
                                      ...prev,
                                      enabledApis: prev.enabledApis.filter(
                                        (api) => api !== source.key
                                      ),
                                    }
                                  : null
                              );
                            }
                          }}
                          className='rounded border-gray-300 text-apex-accent-on-soft focus:ring-apex-accent dark:border-gray-600 dark:bg-gray-700'
                        />
                        <div className='flex-1 min-w-0'>
                          <div className='text-sm font-medium text-gray-900 dark:text-gray-100 truncate'>
                            {source.name}
                          </div>
                          {source.api && (
                            <div className='text-xs text-gray-500 dark:text-gray-400 truncate'>
                              {extractDomain(source.api)}
                            </div>
                          )}
                        </div>
                      </label>
                    ))}
                  </div>

                  {/* 快速操作按钮 */}
                  <div className='mt-4 flex space-x-2'>
                    <ApexButton
                      type='button'
                      tone='surface'
                      size='sm'
                      pull={false}
                      onClick={() =>
                        setEditingUserGroup((prev) =>
                          prev ? { ...prev, enabledApis: [] } : null
                        )
                      }
                      className={adminBtnTone.compact}
                    >
                      全不选（无限制）
                    </ApexButton>
                    <ApexButton
                      type='button'
                      tone='surface'
                      size='sm'
                      pull={false}
                      onClick={() => {
                        const allApis =
                          config?.SourceConfig?.filter(
                            (source) => !source.disabled
                          ).map((s) => s.key) || [];
                        setEditingUserGroup((prev) =>
                          prev ? { ...prev, enabledApis: allApis } : null
                        );
                      }}
                      className={adminBtnTone.compact}
                    >
                      全选
                    </ApexButton>
                  </div>
                </div>

                <div>
                  <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-4'>
                    功能权限
                  </label>
                  <div className='grid grid-cols-1 md:grid-cols-2 gap-3'>
                    {FEATURE_PERMISSION_OPTIONS.map((permission) => (
                      <label
                        key={permission.key}
                        className='flex items-start space-x-3 p-3 border border-gray-200 dark:border-gray-700 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-800 cursor-pointer transition-colors'
                      >
                        <input
                          type='checkbox'
                          checked={editingUserGroup.permissions.includes(
                            permission.key
                          )}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setEditingUserGroup((prev) =>
                                prev
                                  ? {
                                      ...prev,
                                      permissions: [
                                        ...prev.permissions,
                                        permission.key,
                                      ],
                                    }
                                  : null
                              );
                            } else {
                              setEditingUserGroup((prev) =>
                                prev
                                  ? {
                                      ...prev,
                                      permissions: prev.permissions.filter(
                                        (item) => item !== permission.key
                                      ),
                                    }
                                  : null
                              );
                            }
                          }}
                          className='mt-0.5 rounded border-gray-300 text-apex-accent-on-soft focus:ring-apex-accent dark:border-gray-600 dark:bg-gray-700'
                        />
                        <div className='flex-1 min-w-0'>
                          <div className='text-sm font-medium text-gray-900 dark:text-gray-100'>
                            {permission.label}
                          </div>
                          <div className='text-xs text-gray-500 dark:text-gray-400'>
                            {permission.description}
                          </div>
                        </div>
                      </label>
                    ))}
                  </div>
                  <div className='mt-4 flex space-x-2'>
                    <ApexButton
                      type='button'
                      tone='surface'
                      size='sm'
                      pull={false}
                      onClick={() =>
                        setEditingUserGroup((prev) =>
                          prev ? { ...prev, permissions: [] } : null
                        )
                      }
                      className={adminBtnTone.compact}
                    >
                      全不选
                    </ApexButton>
                    <ApexButton
                      type='button'
                      tone='surface'
                      size='sm'
                      pull={false}
                      onClick={() =>
                        setEditingUserGroup((prev) =>
                          prev
                            ? {
                                ...prev,
                                permissions: [...DEFAULT_GROUP_PERMISSIONS],
                              }
                            : null
                        )
                      }
                      className={adminBtnTone.compact}
                    >
                      全选
                    </ApexButton>
                  </div>
                </div>
              </div>

              {/* 操作按钮 */}
              <div className='shrink-0 flex justify-end space-x-3 px-6 py-4 border-t border-gray-200 dark:border-gray-700'>
                <ApexButton
                  type='button'
                  tone='surface'
                  size='md'
                  pull={false}
                  onClick={() => {
                    setShowEditUserGroupForm(false);
                    setEditingUserGroup(null);
                  }}
                >
                  取消
                </ApexButton>
                <ApexButton
                  type='button'
                  tone='primary'
                  size='md'
                  pull={false}
                  icon={
                    isLoading(`userGroup_edit_${editingUserGroup?.name}`) ? (
                      <Loader2
                        className='h-4 w-4 animate-spin'
                        aria-hidden='true'
                      />
                    ) : undefined
                  }
                  iconPosition='start'
                  onClick={() => {
                    void Promise.resolve(handleEditUserGroup()).catch(() => {});
                  }}
                  disabled={isLoading(
                    `userGroup_edit_${editingUserGroup?.name}`
                  )}
                >
                  {isLoading(`userGroup_edit_${editingUserGroup?.name}`)
                    ? '保存中...'
                    : '保存修改'}
                </ApexButton>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* 配置用户组弹窗 */}
      {showConfigureUserGroupModal &&
        selectedUserForGroup &&
        createPortal(
          <div
            className='ptv-scrim-in ptv-modal-scrim apex-admin-overlay fixed inset-0 z-[10000] flex items-center justify-center p-4'
            onClick={() => {
              setShowConfigureUserGroupModal(false);
              setSelectedUserForGroup(null);
              setSelectedUserGroups([]);
            }}
          >
            <div
              className='apex-admin-dialog-shell ptv-modal-surface ptv-modal-in rounded-xl max-w-4xl w-full max-h-[85dvh] flex flex-col overflow-hidden'
              onClick={(e) => e.stopPropagation()}
            >
              <div className='shrink-0 flex items-center justify-between gap-3 px-6 py-4 border-b border-gray-200 dark:border-gray-700'>
                <h3 className='text-xl font-semibold text-gray-900 dark:text-gray-100'>
                  配置用户组 - {selectedUserForGroup.username}
                </h3>
                <button
                  type='button'
                  aria-label='关闭'
                  onClick={() => {
                    setShowConfigureUserGroupModal(false);
                    setSelectedUserForGroup(null);
                    setSelectedUserGroups([]);
                  }}
                  className='min-w-11 min-h-11 inline-flex items-center justify-center rounded-lg text-apex-muted hover:text-apex-text hover:bg-apex-soft transition-colors'
                >
                  <svg
                    className='w-6 h-6'
                    fill='none'
                    stroke='currentColor'
                    viewBox='0 0 24 24'
                  >
                    <path
                      strokeLinecap='round'
                      strokeLinejoin='round'
                      strokeWidth={2}
                      d='M6 18L18 6M6 6l12 12'
                    />
                  </svg>
                </button>
              </div>

              <div className='min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 py-5'>
                <div className='mb-6'>
                  <div className='bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 rounded-lg p-4'>
                    <div className='flex items-center space-x-2 mb-2'>
                      <svg
                        className='w-5 h-5 text-blue-600 dark:text-blue-400'
                        fill='none'
                        stroke='currentColor'
                        viewBox='0 0 24 24'
                      >
                        <path
                          strokeLinecap='round'
                          strokeLinejoin='round'
                          strokeWidth={2}
                          d='M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z'
                        />
                      </svg>
                      <span className='text-sm font-medium text-blue-800 dark:text-blue-300'>
                        配置说明
                      </span>
                    </div>
                    <p className='text-sm text-blue-700 dark:text-blue-400 mt-1'>
                      提示：选择"无用户组"为无限制，选择特定用户组将限制用户只能访问该用户组允许的采集源
                    </p>
                  </div>
                </div>

                {/* 用户组选择 - 下拉选择器 */}
                <div>
                  <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
                    选择用户组：
                  </label>
                  <select
                    value={
                      selectedUserGroups.length > 0 ? selectedUserGroups[0] : ''
                    }
                    onChange={(e) => {
                      const value = e.target.value;
                      setSelectedUserGroups(value ? [value] : []);
                    }}
                    className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-apex-accent focus:border-transparent transition-colors'
                  >
                    <option value=''>无用户组（无限制）</option>
                    {userGroups.map((group) => (
                      <option key={group.name} value={group.name}>
                        {group.name}{' '}
                        {group.enabledApis && group.enabledApis.length > 0
                          ? `(${group.enabledApis.length} 个源)`
                          : ''}
                      </option>
                    ))}
                  </select>
                  <p className='mt-2 text-xs text-gray-500 dark:text-gray-400'>
                    选择"无用户组"为无限制，选择特定用户组将限制用户只能访问该用户组允许的采集源
                  </p>
                </div>
              </div>

              {/* 操作按钮 */}
              <div className='shrink-0 flex justify-end space-x-3 px-6 py-4 border-t border-gray-200 dark:border-gray-700'>
                <ApexButton
                  type='button'
                  tone='surface'
                  size='md'
                  pull={false}
                  onClick={() => {
                    setShowConfigureUserGroupModal(false);
                    setSelectedUserForGroup(null);
                    setSelectedUserGroups([]);
                  }}
                >
                  取消
                </ApexButton>
                <ApexButton
                  type='button'
                  tone='primary'
                  size='md'
                  pull={false}
                  onClick={() => {
                    void Promise.resolve(handleSaveUserGroups()).catch(
                      () => {}
                    );
                  }}
                  disabled={isLoading(
                    `saveUserGroups_${selectedUserForGroup?.username}`
                  )}
                >
                  {isLoading(`saveUserGroups_${selectedUserForGroup?.username}`)
                    ? '配置中...'
                    : '确认配置'}
                </ApexButton>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* 删除用户组确认弹窗 */}
      {showDeleteUserGroupModal &&
        deletingUserGroup &&
        createPortal(
          <div
            className='ptv-scrim-in ptv-modal-scrim apex-admin-overlay fixed inset-0 z-[10050] flex items-center justify-center p-4'
            onClick={() => {
              setShowDeleteUserGroupModal(false);
              setDeletingUserGroup(null);
            }}
          >
            <div
              className='apex-admin-dialog-shell ptv-modal-surface ptv-modal-in rounded-xl max-w-2xl w-full max-h-[85dvh] flex flex-col overflow-hidden'
              onClick={(e) => e.stopPropagation()}
            >
              <div className='shrink-0 flex items-center justify-between gap-3 px-6 py-4 border-b border-gray-200 dark:border-gray-700'>
                <h3 className='text-xl font-semibold text-gray-900 dark:text-gray-100'>
                  确认删除用户组
                </h3>
                <button
                  type='button'
                  aria-label='关闭'
                  onClick={() => {
                    setShowDeleteUserGroupModal(false);
                    setDeletingUserGroup(null);
                  }}
                  className='min-w-11 min-h-11 inline-flex items-center justify-center rounded-lg text-apex-muted hover:text-apex-text hover:bg-apex-soft transition-colors'
                >
                  <svg
                    className='w-6 h-6'
                    fill='none'
                    stroke='currentColor'
                    viewBox='0 0 24 24'
                  >
                    <path
                      strokeLinecap='round'
                      strokeLinejoin='round'
                      strokeWidth={2}
                      d='M6 18L18 6M6 6l12 12'
                    />
                  </svg>
                </button>
              </div>

              <div className='min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 py-5'>
                <div className='bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg p-4 mb-4'>
                  <div className='flex items-center space-x-2 mb-2'>
                    <svg
                      className='w-5 h-5 text-red-600 dark:text-red-400'
                      fill='none'
                      stroke='currentColor'
                      viewBox='0 0 24 24'
                    >
                      <path
                        strokeLinecap='round'
                        strokeLinejoin='round'
                        strokeWidth={2}
                        d='M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.964-.833-2.732 0L3.732 16.5c-.77.833.192 2.5 1.732 2.5z'
                      />
                    </svg>
                    <span className='text-sm font-medium text-red-800 dark:text-red-300'>
                      危险操作警告
                    </span>
                  </div>
                  <p className='text-sm text-red-700 dark:text-red-400'>
                    删除用户组 <strong>{deletingUserGroup.name}</strong>{' '}
                    将影响所有使用该组的用户，此操作不可恢复！
                  </p>
                </div>

                {deletingUserGroup.affectedUsers.length > 0 ? (
                  <div className='bg-yellow-50 dark:bg-yellow-900/20 border border-yellow-200 dark:border-yellow-800 rounded-lg p-4'>
                    <div className='flex items-center space-x-2 mb-2'>
                      <svg
                        className='w-5 h-5 text-yellow-600 dark:text-yellow-400'
                        fill='none'
                        stroke='currentColor'
                        viewBox='0 0 24 24'
                      >
                        <path
                          strokeLinecap='round'
                          strokeLinejoin='round'
                          strokeWidth={2}
                          d='M12 9v2m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z'
                        />
                      </svg>
                      <span className='text-sm font-medium text-yellow-800 dark:text-yellow-300'>
                        ⚠️ 将影响 {deletingUserGroup.affectedUsers.length}{' '}
                        个用户：
                      </span>
                    </div>
                    <div className='space-y-1'>
                      {deletingUserGroup.affectedUsers.map((user, index) => (
                        <div
                          key={index}
                          className='text-sm text-yellow-700 dark:text-yellow-300'
                        >
                          • {user.username}（
                          {user.role === 'admin' ? '管理员' : '用户'}）
                        </div>
                      ))}
                    </div>
                    <p className='text-xs text-yellow-600 dark:text-yellow-400 mt-2'>
                      仅解除这些用户与当前组的关联，其他组不变。
                    </p>
                  </div>
                ) : (
                  <div className='bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800 rounded-lg p-4'>
                    <div className='flex items-center space-x-2'>
                      <svg
                        className='w-5 h-5 text-green-600 dark:text-green-400'
                        fill='none'
                        stroke='currentColor'
                        viewBox='0 0 24 24'
                      >
                        <path
                          strokeLinecap='round'
                          strokeLinejoin='round'
                          strokeWidth={2}
                          d='M5 13l4 4L19 7'
                        />
                      </svg>
                      <span className='text-sm font-medium text-green-800 dark:text-green-300'>
                        ✅ 当前没有用户使用此用户组
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {/* 操作按钮 */}
              <div className='shrink-0 flex justify-end space-x-3 px-6 py-4 border-t border-gray-200 dark:border-gray-700'>
                <ApexButton
                  type='button'
                  tone='surface'
                  size='md'
                  pull={false}
                  onClick={() => {
                    setShowDeleteUserGroupModal(false);
                    setDeletingUserGroup(null);
                  }}
                >
                  取消
                </ApexButton>
                <ApexButton
                  type='button'
                  tone='surface'
                  size='md'
                  pull={false}
                  onClick={() => {
                    void Promise.resolve(handleConfirmDeleteUserGroup()).catch(
                      () => {}
                    );
                  }}
                  disabled={isLoading(
                    `userGroup_delete_${deletingUserGroup?.name}`
                  )}
                  className={adminBtnTone.danger}
                >
                  {isLoading(`userGroup_delete_${deletingUserGroup?.name}`)
                    ? '删除中...'
                    : '确认删除'}
                </ApexButton>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* 删除用户确认弹窗 */}
      {showDeleteUserModal &&
        deletingUser &&
        createPortal(
          <div
            className='ptv-scrim-in ptv-modal-scrim apex-admin-overlay fixed inset-0 z-[10050] flex items-center justify-center p-4'
            onClick={() => {
              setShowDeleteUserModal(false);
              setDeletingUser(null);
            }}
          >
            <div
              className='apex-admin-dialog-shell ptv-modal-surface ptv-modal-in rounded-xl max-w-2xl w-full max-h-[85dvh] flex flex-col overflow-hidden'
              onClick={(e) => e.stopPropagation()}
            >
              <div className='shrink-0 flex items-center justify-between gap-3 px-6 py-4 border-b border-gray-200 dark:border-gray-700'>
                <h3 className='text-xl font-semibold text-gray-900 dark:text-gray-100'>
                  确认删除用户
                </h3>
                <button
                  type='button'
                  aria-label='关闭'
                  onClick={() => {
                    setShowDeleteUserModal(false);
                    setDeletingUser(null);
                  }}
                  className='min-w-11 min-h-11 inline-flex items-center justify-center rounded-lg text-apex-muted hover:text-apex-text hover:bg-apex-soft transition-colors'
                >
                  <svg
                    className='w-6 h-6'
                    fill='none'
                    stroke='currentColor'
                    viewBox='0 0 24 24'
                  >
                    <path
                      strokeLinecap='round'
                      strokeLinejoin='round'
                      strokeWidth={2}
                      d='M6 18L18 6M6 6l12 12'
                    />
                  </svg>
                </button>
              </div>

              <div className='min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 py-5'>
                <div className='bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg p-4'>
                  <div className='flex items-center space-x-2 mb-2'>
                    <svg
                      className='w-5 h-5 text-red-600 dark:text-red-400'
                      fill='none'
                      stroke='currentColor'
                      viewBox='0 0 24 24'
                    >
                      <path
                        strokeLinecap='round'
                        strokeLinejoin='round'
                        strokeWidth={2}
                        d='M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.964-.833-2.732 0L3.732 16.5c-.77.833.192 2.5 1.732 2.5z'
                      />
                    </svg>
                    <span className='text-sm font-medium text-red-800 dark:text-red-300'>
                      危险操作警告
                    </span>
                  </div>
                  <p className='text-sm text-red-700 dark:text-red-400'>
                    删除用户 <strong>{deletingUser}</strong>{' '}
                    将同时删除其搜索历史、播放记录和收藏夹，此操作不可恢复！
                  </p>
                </div>
              </div>

              {/* 操作按钮 */}
              <div className='shrink-0 flex justify-end space-x-3 px-6 py-4 border-t border-gray-200 dark:border-gray-700'>
                <ApexButton
                  type='button'
                  tone='surface'
                  size='md'
                  pull={false}
                  onClick={() => {
                    setShowDeleteUserModal(false);
                    setDeletingUser(null);
                  }}
                >
                  取消
                </ApexButton>
                <ApexButton
                  type='button'
                  tone='surface'
                  size='md'
                  pull={false}
                  onClick={() => {
                    void Promise.resolve(handleConfirmDeleteUser()).catch(
                      () => {}
                    );
                  }}
                  className={adminBtnTone.danger}
                >
                  确认删除
                </ApexButton>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* 批量设置用户组弹窗 */}
      {showBatchUserGroupModal &&
        createPortal(
          <div
            className='ptv-scrim-in ptv-modal-scrim apex-admin-overlay fixed inset-0 z-[10000] flex items-center justify-center p-4'
            onClick={() => {
              setShowBatchUserGroupModal(false);
              setSelectedUserGroup('');
            }}
          >
            <div
              className='apex-admin-dialog-shell ptv-modal-surface ptv-modal-in rounded-xl max-w-2xl w-full max-h-[85dvh] flex flex-col overflow-hidden'
              onClick={(e) => e.stopPropagation()}
            >
              <div className='shrink-0 flex items-center justify-between gap-3 px-6 py-4 border-b border-gray-200 dark:border-gray-700'>
                <h3 className='text-xl font-semibold text-gray-900 dark:text-gray-100'>
                  批量设置用户组
                </h3>
                <button
                  type='button'
                  aria-label='关闭'
                  onClick={() => {
                    setShowBatchUserGroupModal(false);
                    setSelectedUserGroup('');
                  }}
                  className='min-w-11 min-h-11 inline-flex items-center justify-center rounded-lg text-apex-muted hover:text-apex-text hover:bg-apex-soft transition-colors'
                >
                  <svg
                    className='w-6 h-6'
                    fill='none'
                    stroke='currentColor'
                    viewBox='0 0 24 24'
                  >
                    <path
                      strokeLinecap='round'
                      strokeLinejoin='round'
                      strokeWidth={2}
                      d='M6 18L18 6M6 6l12 12'
                    />
                  </svg>
                </button>
              </div>

              <div className='min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 py-5'>
                <div className='bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 rounded-lg p-4 mb-4'>
                  <div className='flex items-center space-x-2 mb-2'>
                    <svg
                      className='w-5 h-5 text-blue-600 dark:text-blue-400'
                      fill='none'
                      stroke='currentColor'
                      viewBox='0 0 24 24'
                    >
                      <path
                        strokeLinecap='round'
                        strokeLinejoin='round'
                        strokeWidth={2}
                        d='M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z'
                      />
                    </svg>
                    <span className='text-sm font-medium text-blue-800 dark:text-blue-300'>
                      批量操作说明
                    </span>
                  </div>
                  <p className='text-sm text-blue-700 dark:text-blue-400'>
                    将为选中的 <strong>{selectedUsers.size} 个用户</strong>{' '}
                    设置用户组，选择"无用户组"为无限制
                  </p>
                </div>

                <div>
                  <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
                    选择用户组：
                  </label>
                  <select
                    onChange={(e) => setSelectedUserGroup(e.target.value)}
                    className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-apex-accent focus:border-transparent transition-colors'
                    value={selectedUserGroup}
                  >
                    <option value=''>无用户组（无限制）</option>
                    {userGroups.map((group) => (
                      <option key={group.name} value={group.name}>
                        {group.name}{' '}
                        {group.enabledApis && group.enabledApis.length > 0
                          ? `(${group.enabledApis.length} 个源)`
                          : ''}
                      </option>
                    ))}
                  </select>
                  <p className='mt-2 text-xs text-gray-500 dark:text-gray-400'>
                    选择"无用户组"为无限制，选择特定用户组将限制用户只能访问该用户组允许的采集源
                  </p>
                </div>
              </div>

              {/* 操作按钮 */}
              <div className='shrink-0 flex justify-end space-x-3 px-6 py-4 border-t border-gray-200 dark:border-gray-700'>
                <ApexButton
                  type='button'
                  tone='surface'
                  size='md'
                  pull={false}
                  onClick={() => {
                    setShowBatchUserGroupModal(false);
                    setSelectedUserGroup('');
                  }}
                >
                  取消
                </ApexButton>
                <ApexButton
                  type='button'
                  tone='primary'
                  size='md'
                  pull={false}
                  onClick={() => {
                    void Promise.resolve(
                      handleBatchSetUserGroup(selectedUserGroup)
                    ).catch(() => {});
                  }}
                  disabled={isLoading('batchSetUserGroup')}
                >
                  {isLoading('batchSetUserGroup') ? '设置中...' : '确认设置'}
                </ApexButton>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* 通用弹窗组件 */}
      <AlertModal
        isOpen={alertModal.isOpen}
        onClose={hideAlert}
        type={alertModal.type}
        title={alertModal.title}
        message={alertModal.message}
        timer={alertModal.timer}
        showConfirm={alertModal.showConfirm}
        confirmText={alertModal.confirmText}
        onConfirm={alertModal.onConfirm}
      />
    </div>
  );
};
