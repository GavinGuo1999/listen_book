# Docker 本地部署

## 组成

- `web`：Nginx 提供前端静态文件并代理 `/api`。
- `api`：FastAPI，只在 Docker 内部网络监听。
- `worker`：处理解析、音频生成和缓存维护任务。
- `db`：PostgreSQL 18，使用 Docker 命名卷保存数据库。
- `migrate`：每次启动前执行 Alembic，完成后退出。

默认只开放 `http://127.0.0.1:8090/`，不会把 PostgreSQL 或 FastAPI 端口暴露到宿主机。

## 首次部署

先停止开发服务并生成、校验完整备份：

```powershell
scripts\stop-dev.bat
.venv\Scripts\python.exe scripts\create_backup.py
.venv\Scripts\python.exe scripts\verify_backup.py backups\listen-book-YYYYMMDD-HHMMSS.zip
```

普通备份可直接恢复：

```powershell
.\scripts\docker-deploy.ps1 -RestoreArchive .\backups\listen-book-YYYYMMDD-HHMMSS.zip
```

如果备份数据库保存的是旧 Windows 绝对路径，同时传入原存储根目录：

```powershell
.\scripts\docker-deploy.ps1 `
  -RestoreArchive .\backups\listen-book-YYYYMMDD-HHMMSS.zip `
  -SourceStorageRoot D:\listen_book\storage
```

脚本会创建不提交 Git 的 `.env.docker`，其中包含随机数据库密码和会话密钥。恢复前会校验归档并停止 Web、API 和 Worker；路径转换要求每个书籍和音频文件都存在，否则不会提交转换结果。

## 日常操作

查看状态：

```powershell
docker compose --env-file .env.docker ps
```

查看日志：

```powershell
docker compose --env-file .env.docker logs -f api worker web db
```

停止与重新启动：

```powershell
docker compose --env-file .env.docker stop
docker compose --env-file .env.docker up -d
```

更新代码后重新部署：

```powershell
.\scripts\docker-deploy.ps1
```

容器设置为 `unless-stopped`；Docker Desktop 重启后会自动恢复。

## 数据与备份

- 数据库：Docker 命名卷 `listen-book_postgres-data`。
- 书籍、音频和容器备份：`docker-data/`。
- 迁移前备份：`backups/`。
- Docker 密钥：`.env.docker`。

不要提交或公开 `.env.docker`、`docker-data/` 和 `backups/`。

创建容器数据备份前，先停止会写数据的服务，只保留数据库：

```powershell
docker compose --env-file .env.docker stop web api worker
docker compose --env-file .env.docker run --rm --no-deps api `
  python /app/scripts/create_backup.py --output-dir /data/backups
docker compose --env-file .env.docker run --rm --no-deps api `
  python /app/scripts/verify_backup.py /data/backups/listen-book-YYYYMMDD-HHMMSS.zip
docker compose --env-file .env.docker up -d
```

## 局域网访问

需要让同一局域网设备访问时，在 `.env.docker` 中将：

```text
LISTEN_BOOK_BIND_ADDRESS=0.0.0.0
```

重新运行部署脚本，并只在 Windows 防火墙中允许可信的专用网络访问 8090 端口。公网部署还需要 HTTPS、关闭开放注册和登录限流，不应直接使用当前 HTTP 配置暴露到互联网。
