import { prepareRestore } from '@/lib/admin-restore';
import { reportAppError } from '@/lib/app-error';
/* eslint-disable @typescript-eslint/no-explicit-any,no-console */

import { NextRequest, NextResponse } from 'next/server';
import { promisify } from 'util';
import { gunzip } from 'zlib';

import { requireSiteOwner } from '@/app/api/admin/_owner';
import { encodeAdminConfig } from '@/lib/compressed-json';
import { configSelfCheck } from '@/lib/config';
import { SimpleCrypto } from '@/lib/crypto';
import { db } from '@/lib/db';
import { legadoSubscriptionStore } from '@/lib/legado/subscription-store';
import { updateProgress, clearProgress } from '@/lib/data-migration-progress';

export const runtime = 'nodejs';

const gunzipAsync = promisify(gunzip);
const MAX_IMPORT_FILE_BYTES = 64 * 1024 * 1024;

let importing = false;

export async function POST(req: NextRequest) {
  let locked = false;
  let started = false;
  try {
    // 验证存储类型、身份和权限（只有站长可以导入数据）
    const owner = requireSiteOwner(req, {
      checkLocalStorageFirst: true,
      localStorageError: '不支持本地存储进行数据迁移',
      unauthorizedError: '未登录',
      forbiddenError: '权限不足，只有站长可以导入数据',
      forbiddenStatus: 401,
    });
    if (typeof owner !== 'string') return owner;

    const storageType = process.env.NEXT_PUBLIC_STORAGE_TYPE || 'localstorage';
    const username = owner; // 存储到局部变量以便 TypeScript 类型推断

    if (importing) {
      return NextResponse.json({ error: '已有恢复任务进行中，请稍后再试' }, { status: 409 });
    }
    locked = true;
    importing = true;
    updateProgress(username, 'import', 'checking', 0, 1, '正在检查备份与用户数据，尚未清空站点');

    // 解析表单数据
    const formData = await req.formData();
    const file = formData.get('file') as File;
    const password = formData.get('password') as string;

    if (!file || typeof file.text !== 'function') {
      return NextResponse.json({ error: '请选择备份文件' }, { status: 400 });
    }

    if (typeof file.size === 'number' && file.size > MAX_IMPORT_FILE_BYTES) {
      return NextResponse.json(
        { error: '备份文件过大，最大支持 64MB' },
        { status: 413 }
      );
    }

    if (!password || typeof password !== 'string') {
      return NextResponse.json({ error: '请提供解密密码' }, { status: 400 });
    }

    // 读取文件内容
    const encryptedData = await file.text();

    // 解密数据
    let decryptedData: string;
    try {
      decryptedData = SimpleCrypto.decrypt(encryptedData, password);
    } catch (error) {
      return NextResponse.json({ error: '解密失败，请检查密码是否正确' }, { status: 400 });
    }

    let importData: any;
    try {
      const decompressed = await gunzipAsync(Buffer.from(decryptedData, 'base64'), {maxOutputLength: 128 * 1024 * 1024});
      importData = JSON.parse(decompressed.toString());
    } catch {
      return NextResponse.json({ error: '无法读取备份，请检查文件是否完整及密码是否正确' }, { status: 400 });
    }

    let usersV2Map: ReturnType<typeof prepareRestore>;
    try {
      usersV2Map = prepareRestore(importData);
      legadoSubscriptionStore.validateBackup(importData.data.adminConfig, importData.data.legadoRules);
    } catch (error) {
      return NextResponse.json(
        { error: (error instanceof Error ? error.message : '备份校验失败') + '。现有数据未修改。' },
        { status: 400 }
      );
    }

    const storage = (db as any).storage;
    const relational = ['d1', 'turso', 'postgres'].includes(storageType);
    const canRestore = relational
      ? typeof storage?.createUserWithHashedPassword === 'function'
      : typeof storage?.withRetry === 'function' &&
        ['hSet', 'zAdd', 'set'].every(key => typeof storage.client?.[key] === 'function');
    if (!canRestore) {
      return NextResponse.json({ error: '当前存储不支持完整恢复，现有数据未修改' }, { status: 400 });
    }
    try {
      importData.data.adminConfig = configSelfCheck(importData.data.adminConfig);
      if (!relational) encodeAdminConfig(importData.data.adminConfig);
    } catch {
      return NextResponse.json({ error: '备份中的站点配置无效，现有数据未修改' }, { status: 400 });
    }

    const userData = importData.data.userData;
    const usernames = Object.keys(userData);
    const userCount = usernames.length;
    const batchSize = Number(process.env.DATA_MIGRATION_CHUNK_SIZE);
    const CHUNK_SIZE = Number.isSafeInteger(batchSize) && batchSize > 0 ? batchSize : 10;
    const backupHasMangaData = usernames.some(name => userData[name].mangaData !== undefined);
    const backupHasBookData = usernames.some(name => userData[name].bookData !== undefined);

    // 未随备份导出的阅读记录按同名用户保留，不能在清库后才尝试读取。
    for (const name of usernames) {
      const user = userData[name];
      if (user.mangaData === undefined) {
        user.mangaData = {
          shelf: await db.getAllMangaShelf(name),
          readRecords: await db.getAllMangaReadRecords(name),
        };
      }
      if (user.bookData === undefined) {
        user.bookData = {
          shelf: await db.getAllBookShelf(name),
          readRecords: await db.getAllBookReadRecords(name),
        };
      }
    }

    // Redis 清库不移除全局键，可先验证新分片全部写入成功。关系型后端会清空全局表。
    const {adminConfig, legadoRules} = importData.data;
    const previous = relational ? [] : (await db.getAdminConfig())?.OPDSConfig?.LegadoSubscriptions || [];
    if (!relational) {
      await legadoSubscriptionStore.restoreRules(adminConfig, legadoRules);
      // 新版本标识也计入配置容量，清库前再次检查最终写入内容。
      encodeAdminConfig(adminConfig);
    }

    // 开始导入数据 - 先清空现有数据
    updateProgress(username, 'import', 'clearing', 0, 1, '正在清空现有数据...');
    started = true;
    await db.clearAllData();

    // 额外清除所有V2用户（clearAllData可能只清除旧版用户）
    const existingUsers = await db.getUserListV2(0, 1000000, process.env.USERNAME);
    for (const user of existingUsers.users) {
      await db.deleteUserV2(user.username);
    }
    console.log(`已清除 ${existingUsers.users.length} 个现有V2用户`);

    // 导入已校验的管理员配置
    if (relational) await legadoSubscriptionStore.restoreRules(adminConfig, legadoRules);
    await db.saveAdminConfig(importData.data.adminConfig);
    legadoSubscriptionStore.clearCache();
    for (const item of previous) await legadoSubscriptionStore.retire(item);

    // 清除短剧视频源缓存（因为导入的配置可能包含不同的视频源）
    try {
      const { clearStoredDuanjuSources } = await import('@/lib/duanju');
      await clearStoredDuanjuSources();
      console.log('已清除短剧视频源缓存');
    } catch (error) {
      reportAppError(error, "清除短剧视频源缓存失败");
      // 不影响主流程，继续执行
    }

    updateProgress(username, 'import', 'importing', 0, userCount, '开始导入用户数据...');

    let importedCount = 0;

    for (let i = 0; i < usernames.length; i += CHUNK_SIZE) {
      const chunk = usernames.slice(i, i + CHUNK_SIZE);
      console.log(`处理第 ${Math.floor(i / CHUNK_SIZE) + 1} 批用户 (${chunk.length} 个)`);
      updateProgress(
        username,
        'import',
        'importing',
        importedCount,
        userCount,
        `正在导入用户数据 (${importedCount}/${userCount})...`
      );

      // 并行导入当前批次的用户
      const importPromises = chunk.map(async (username) => {
        try {
          const user = userData[username];
          const DATA_BATCH_SIZE = CHUNK_SIZE;
          const userV2 = usersV2Map.get(username);
          const role = username === process.env.USERNAME
            ? 'owner'
            : userV2?.role === 'admin' ? 'admin' : 'user';
          const createdAt = Number(userV2?.created_at) || Date.now();

          if (relational) {
            await storage.createUserWithHashedPassword(
              username, user.passwordV2, role, createdAt, userV2?.tags,
              userV2?.oidcSub, userV2?.enabledApis, userV2?.banned
            );
          } else {
            // Redis 存储：直接设置用户信息
            const userInfoKey = `user:${username}:info`;
            const userInfo: Record<string, string> = {
              role,
              banned: String(userV2?.banned || false),
              password: user.passwordV2,
              created_at: createdAt.toString(),
            };

            if (Array.isArray(userV2?.tags) && userV2.tags.length > 0) {
              userInfo.tags = JSON.stringify(userV2.tags);
            }

            if (userV2?.oidcSub) {
              userInfo.oidcSub = String(userV2.oidcSub);
            }

            if (Array.isArray(userV2?.enabledApis) && userV2.enabledApis.length > 0) {
              userInfo.enabledApis = JSON.stringify(userV2.enabledApis);
            }

            await storage.withRetry(() => storage.client.hSet(userInfoKey, userInfo));
            await storage.withRetry(() => storage.client.zAdd('user:list', {
              score: createdAt,
              value: username,
            }));

            if (userV2?.oidcSub) {
              const oidcSubKey = `oidc:sub:${userV2.oidcSub}`;
              await storage.withRetry(() => storage.client.set(oidcSubKey, username));
            }
          }

          // 并行导入用户的各类数据
          const writes = await Promise.allSettled([
            // 导入播放记录（批量）
            (async () => {
              if (user.playRecords) {
                const entries = Object.entries(user.playRecords);
                // 使用配置的批处理大小
                for (let j = 0; j < entries.length; j += DATA_BATCH_SIZE) {
                  const batch = entries.slice(j, j + DATA_BATCH_SIZE);
                  await Promise.all(
                    batch.map(([key, record]) =>
                      (db as any).storage.setPlayRecord(username, key, record)
                    )
                  );
                }
              }
            })(),

            // 导入收藏夹（批量）
            (async () => {
              if (user.favorites) {
                const entries = Object.entries(user.favorites);
                for (let j = 0; j < entries.length; j += DATA_BATCH_SIZE) {
                  const batch = entries.slice(j, j + DATA_BATCH_SIZE);
                  await Promise.all(
                    batch.map(([key, favorite]) =>
                      (db as any).storage.setFavorite(username, key, favorite)
                    )
                  );
                }
              }
            })(),

            // 导入搜索历史（批量）
            (async () => {
              if (user.searchHistory && Array.isArray(user.searchHistory)) {
                const reversed = user.searchHistory.reverse();
                for (let j = 0; j < reversed.length; j += DATA_BATCH_SIZE) {
                  const batch = reversed.slice(j, j + DATA_BATCH_SIZE);
                  await Promise.all(
                    batch.map((keyword: string) => db.addSearchHistory(username, keyword))
                  );
                }
              }
            })(),

            // 导入跳过片头片尾配置（批量）
            (async () => {
              if (user.skipConfigs) {
                const entries = Object.entries(user.skipConfigs);
                for (let j = 0; j < entries.length; j += DATA_BATCH_SIZE) {
                  const batch = entries.slice(j, j + DATA_BATCH_SIZE);
                  await Promise.all(
                    batch.map(([key, skipConfig]) => {
                      const [source, ...parts] = key.split('+');
                      const id = parts.join('+');
                      if (source && id) {
                        return db.setSkipConfig(username, source, id, skipConfig as any);
                      }
                      return Promise.resolve();
                    })
                  );
                }
              }
            })(),

            // 导入音乐 V2 播放记录（批量）
            (async () => {
              const historyRecords = Array.isArray(user.musicV2History)
                ? user.musicV2History
                : [];

              if (historyRecords.length > 0) {
                for (let j = 0; j < historyRecords.length; j += DATA_BATCH_SIZE) {
                  const batch = historyRecords.slice(j, j + DATA_BATCH_SIZE);
                  await db.batchUpsertMusicV2History(
                    username,
                    batch.map((record: any) => ({
                      ...record,
                      source: record.source,
                      songId: record.songId,
                      name: record.name,
                      artist: record.artist,
                      playProgressSec: record.playProgressSec || 0,
                      lastPlayedAt: record.lastPlayedAt || Date.now(),
                      playCount: record.playCount || 1,
                      createdAt: record.createdAt || Date.now(),
                      updatedAt: record.updatedAt || Date.now(),
                    }))
                  );
                }
              }
            })(),

            // 导入音乐 V2 歌单
            (async () => {
              const playlists = Array.isArray(user.musicV2Playlists)
                ? user.musicV2Playlists
                : [];

              if (playlists.length > 0) {
                for (const playlist of playlists) {
                  await db.createMusicV2Playlist(username, {
                    id: playlist.id,
                    name: playlist.name,
                    description: playlist.description,
                    cover: playlist.cover,
                  });

                  // 批量导入歌单中的歌曲
                  if (playlist.songs && Array.isArray(playlist.songs)) {
                    for (let j = 0; j < playlist.songs.length; j += DATA_BATCH_SIZE) {
                      const batch = playlist.songs.slice(j, j + DATA_BATCH_SIZE);
                      await Promise.all(
                        batch.map((song: any, index: number) =>
                          db.addMusicV2PlaylistItem(playlist.id, {
                            playlistId: playlist.id,
                            songId: song.songId || song.id,
                            source: song.source || song.platform,
                            songmid: song.songmid,
                            name: song.name,
                            artist: song.artist,
                            album: song.album,
                            cover: song.cover || song.pic,
                            durationSec: song.durationSec || song.duration || 0,
                            durationText: song.durationText,
                            hash: song.hash,
                            copyrightId: song.copyrightId,
                            albumId: song.albumId,
                            lrcUrl: song.lrcUrl,
                            mrcUrl: song.mrcUrl,
                            trcUrl: song.trcUrl,
                            sortOrder: song.sortOrder ?? (j + index),
                            addedAt: song.addedAt || Date.now(),
                            updatedAt: song.updatedAt || Date.now(),
                          })
                        )
                      );
                    }
                  }
                }
              }
            })(),

            // 导入漫画书架 / 阅读记录
            (async () => {
              const mangaShelfEntries = Object.entries((user.mangaData?.shelf || {}));
              for (let j = 0; j < mangaShelfEntries.length; j += DATA_BATCH_SIZE) {
                const batch = mangaShelfEntries.slice(j, j + DATA_BATCH_SIZE);
                await Promise.all(
                  batch.map(([, item]: [string, any]) => db.saveMangaShelf(username, item.sourceId, item.mangaId, item))
                );
              }

              const mangaReadEntries = Object.entries((user.mangaData?.readRecords || {}));
              for (let j = 0; j < mangaReadEntries.length; j += DATA_BATCH_SIZE) {
                const batch = mangaReadEntries.slice(j, j + DATA_BATCH_SIZE);
                await Promise.all(
                  batch.map(([, record]: [string, any]) => db.saveMangaReadRecord(username, record.sourceId, record.mangaId, record))
                );
              }
            })(),

            // 导入电子书书架 / 阅读记录
            (async () => {
              const bookShelfEntries = Object.entries((user.bookData?.shelf || {}));
              for (let j = 0; j < bookShelfEntries.length; j += DATA_BATCH_SIZE) {
                const batch = bookShelfEntries.slice(j, j + DATA_BATCH_SIZE);
                await Promise.all(
                  batch.map(([, item]: [string, any]) => db.saveBookShelf(username, item.sourceId, item.bookId, item))
                );
              }

              const bookReadEntries = Object.entries((user.bookData?.readRecords || {}));
              for (let j = 0; j < bookReadEntries.length; j += DATA_BATCH_SIZE) {
                const batch = bookReadEntries.slice(j, j + DATA_BATCH_SIZE);
                await Promise.all(
                  batch.map(([, record]: [string, any]) => db.saveBookReadRecord(username, record.sourceId, record.bookId, record))
                );
              }
            })()
          ]);

          const failure = writes.find(result => result.status === 'rejected');
          if (failure?.status === 'rejected') throw failure.reason;
          return true;
        } catch (error) {
          reportAppError(error, "后台配置服务");
          return false;
        }
      });

      // 等待当前批次完成
      const results = await Promise.all(importPromises);
      importedCount += results.filter(r => r).length;

      console.log(`已完成 ${importedCount}/${userCount} 个用户`);
      updateProgress(
        username,
        'import',
        'importing',
        importedCount,
        userCount,
        `已导入 ${importedCount}/${userCount} 个用户`
      );
    }

    if (importedCount !== userCount) {
      const message = '恢复未完成，成功 ' + importedCount + ' 个用户，失败 ' +
        (userCount - importedCount) + ' 个。站点已发生变更，请检查日志并使用完整备份恢复。';
      return NextResponse.json({ error: message }, { status: 500 });
    }
    updateProgress(username, 'import', 'completed', importedCount, userCount, '导入完成！');


    return NextResponse.json({
      message: '数据导入成功',
      importedUsers: importedCount,
      importedUsersV2: importData.data.usersV2?.length || 0,
      importedMangaData: backupHasMangaData,
      importedBookData: backupHasBookData,
      timestamp: importData.timestamp,
      serverVersion: typeof importData.serverVersion === 'string' ? importData.serverVersion : '未知版本'
    });

  } catch (error) {
    reportAppError(error, "数据导入失败");
    const message = started
      ? '恢复中断，站点数据可能已部分更新。请检查日志并使用完整备份恢复。'
      : '恢复前检查失败，现有数据未修改。请检查存储连接和备份文件。';
    return NextResponse.json({ error: message }, { status: 500 });
  } finally {
    if (locked) {
      importing = false;
      clearProgress(process.env.USERNAME!, 'import');
    }
  }
}
