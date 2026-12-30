# Apex TV 在 Vercel 上的 Postgres 配置

首次部署可按 [README 的快速部署说明](README.md#deploy)使用 Upstash Redis。本文适用于已有兼容 Postgres 数据库的站点。

> [!IMPORTANT]
> 当前仓库提供 [Postgres 适配器](src/lib/postgres-adapter.ts)和[存储实现](src/lib/postgres.db.ts)，没有附带建表或迁移脚本。连接空数据库后，应用仍然无法读写收藏和播放记录。

## 配置前检查

确认数据库已有当前版本需要的表、字段和约束。以播放记录为例，应用按用户名和记录键读取 `play_records`，保存时依赖 `(username, key)` 上的唯一约束或唯一索引。切换存储前请备份原有数据和配置，更改环境变量不会自动迁移数据。

## 连接数据库

在 Vercel 项目的 **Settings → Environment Variables** 中为目标环境设置以下变量。连接字符串和密码仅填写在部署环境中，请勿提交到仓库。

| 变量 | 说明 |
| --- | --- |
| `NEXT_PUBLIC_STORAGE_TYPE` | 填写 `postgres` |
| `POSTGRES_URL` | 与项目使用的 `@vercel/postgres` 兼容的数据库连接字符串 |
| `USERNAME` | 站长账号 |
| `PASSWORD` | 独立的强密码 |

保存后重新部署，使用站长账号登录，按[服务接入说明](README.md#services)配置媒体来源。

## 验证数据能否保存

添加一条收藏并播放一段视频，再从另一台设备登录同一账号，检查「我的收藏」和「最近观看」。若部署成功但记录无法保存，请查看服务端日志，核对连接配置、表结构和读写权限。

## 观影室

数据库负责保存数据。观影室另需实时服务，Vercel 默认部署不会启动 [server.js](server.js) 中的内置服务。要使用观影室，请在管理后台配置外部实时服务。
