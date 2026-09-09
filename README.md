# Listen Book · 家庭读书与听书

把 TXT / EPUB 变成可以边读边听的个人书库。

Listen Book 是面向本地自用和家庭局域网的 Web 应用。上传电子书后，即可在浏览器里阅读、收听中英文朗读，并从上次停下的位置继续。家人可以共用书库，每个账号独立保存阅读进度和朗读偏好。

当前版本：`v0.8.1`。基于 React、FastAPI 和 PostgreSQL，使用 Edge TTS 生成语音，支持 Docker 部署。

[快速开始](#快速开始) · [Docker 部署](#docker-部署) · [运行手册](docs/runbook.md) · [更新记录](CHANGELOG.md)

## 界面预览

![Listen Book 阅读与播放界面：书库侧栏、播放控制、当前句高亮和睡眠定时](docs/images/reader.png)

阅读与播放界面，支持逐句高亮、章节音频预生成和睡眠定时。

## 功能亮点

- **上传即读**：支持 TXT、EPUB，自动解析章节并切分句子；EPUB 解析会清理目录、封面、版权页、脚注等非正文内容。
- **边读边听**：按句朗读与高亮滚动，支持上一句、下一句、章节切换，以及跨章节连续播放。
- **接着上次听**：按账号保存阅读进度和精确音频位置，重新打开后可恢复。
- **个性化朗读**：中英文自动选用对应音色，可分别设置中文、英文声音和 0.8x–1.2x 语速；针对对白、感叹和省略号等做基础韵律调整。
- **睡眠定时**：支持 15 / 30 / 60 分钟或本章结束后停止，刷新页面后保留原截止时间。
- **音频缓存**：已生成音频可重复使用，支持章节预生成；不同音色和语速使用独立缓存。
- **家庭共用书库**：注册登录后使用，管理员上传自动发布，普通用户上传经管理员审核后共享。
- **管理与维护**：提供系统状态、书籍审核、用户管理、任务队列、缓存维护和操作审计六个后台视图；支持批量审核、失败任务重试及完整数据备份恢复。

## 使用流程

1. 登录账号，上传一本 TXT 或 EPUB 电子书。
2. 等待后台解析完成；普通用户上传的书籍需经管理员批准后向其他用户公开。
3. 打开书籍，选择章节，点击播放即可边读边听。
4. 根据喜好调整中英文音色、语速，或设置睡眠定时器。
5. 下次登录同一账号，继续上次的阅读与播放进度。

书籍解析和语音生成由独立 Worker 处理，支持失败重试和服务重启后的任务恢复。

## 快速开始

以下命令适用于 Windows PowerShell。需要 Python 3.12+、Node.js 22（与 CI 一致）和运行中的 PostgreSQL。

### 1. 获取项目并安装依赖

```powershell
git clone https://github.com/GavinGuo1999/listen_book.git
cd listen_book
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -e "./backend[dev]"
Copy-Item .env.example .env

Push-Location frontend
npm ci
Pop-Location
```

已有 `.env` 时请保留自己的配置，不要重复覆盖。

### 2. 初始化数据库

在 PostgreSQL 管理工具中，以有建库权限的账号执行以下 SQL，将示例密码替换为自己的密码：

```sql
CREATE USER listen_book_app WITH PASSWORD 'replace-with-your-password';
CREATE DATABASE listen_book OWNER listen_book_app;
```

编辑项目根目录的 `.env`：

| 配置项 | 用途 |
| --- | --- |
| `LISTEN_BOOK_DATABASE_URL` | PostgreSQL 连接串，用户名、密码和数据库名需与上一步一致 |
| `LISTEN_BOOK_SECRET_KEY` | 替换为随机会话密钥 |
| `LISTEN_BOOK_BOOTSTRAP_ADMIN_USERNAME` | 初始管理员用户名 |
| `LISTEN_BOOK_BOOTSTRAP_ADMIN_PASSWORD` | 初始管理员密码，请替换示例值 |
| `LISTEN_BOOK_STORAGE_ROOT` | 书籍、解析结果和音频的存储目录，默认 `../storage` |

配置格式见 [.env.example](.env.example)。服务启动时会创建或更新初始管理员账号，确保其启用并拥有管理员权限；普通注册账号不会自动成为管理员。

### 3. 启动应用

在项目根目录执行：

```powershell
.\scripts\start-dev.bat
```

脚本先执行数据库迁移，再分别打开 Worker、后端和前端三个窗口。保持这些窗口运行，在浏览器中访问 [http://127.0.0.1:5173/](http://127.0.0.1:5173/)，使用配置的管理员账号登录。

停止服务：

```powershell
.\scripts\stop-dev.bat
```

## Docker 部署

项目提供 Docker Compose 配置，包含 Nginx 前端、API、Worker、PostgreSQL 和数据库迁移服务。现有 Windows 部署脚本需要 Docker Desktop、Node.js 和已安装的前端依赖。

已有本地书库时，先停止开发服务，创建并校验备份，再迁移到 Docker：

```powershell
.\scripts\stop-dev.bat
.\.venv\Scripts\python.exe scripts\create_backup.py
.\.venv\Scripts\python.exe scripts\verify_backup.py backups\listen-book-YYYYMMDD-HHMMSS.zip
.\scripts\docker-deploy.ps1 -RestoreArchive .\backups\listen-book-YYYYMMDD-HHMMSS.zip
```

请将归档文件名替换为实际生成的文件名。后续更新代码后执行：

```powershell
.\scripts\docker-deploy.ps1
```

默认访问 [http://127.0.0.1:8090/](http://127.0.0.1:8090/)。数据库使用 Docker 命名卷，书籍和音频保存在 `docker-data/`，本地配置保存在 `.env.docker`。

当前 Compose 未传入初始管理员配置，上面的迁移流程会保留原有账号；全新空库部署需另行配置管理员。旧存储路径转换、局域网访问和容器备份步骤见 [Docker 部署说明](docs/docker-deployment.md)。

## 使用范围与限制

- 面向个人电脑和家庭局域网，当前配置不适合直接暴露到公网。
- 支持 TXT、EPUB，暂不支持 PDF、AI 讲书或多角色配音。
- **生成新语音需要联网**：朗读使用 Edge TTS 在线服务，待朗读文本会发送给该服务；书籍和生成的音频保存在部署机器上。
- 后台采用管理员、普通用户两级权限；任务队列面向单机运行，暂不提供分布式调度。
- 备份包含数据库、上传文件、解析结果及音频缓存。恢复会替换当前数据，需停服并显式确认，详见 [运行手册](docs/runbook.md)。

## 技术栈与目录

| 层级 | 技术 |
| --- | --- |
| 前端 | React 18、TypeScript、Vite |
| 后端 | FastAPI、SQLAlchemy、Alembic |
| 数据库 | PostgreSQL |
| 语音 | Edge TTS、MP3 本地缓存 |
| 部署与验证 | Docker Compose、Nginx、pytest、Ruff、Playwright、GitHub Actions |

```text
backend/     API、数据模型、解析与朗读服务、后台 Worker
frontend/    书库、阅读器、播放器与管理后台
scripts/     开发启动、备份恢复、部署与验证脚本
docs/        部署、运维、版本验收和 TTS 评测文档
samples/     切句、EPUB 和朗读回归样例
storage/     本地上传文件、解析结果及音频缓存
```

## 开发验证

在项目根目录执行后端测试与静态检查：

```powershell
.\.venv\Scripts\python.exe -m pytest backend\tests -q
.\.venv\Scripts\ruff.exe check backend scripts
```

构建前端：

```powershell
Push-Location frontend
npm run build
Pop-Location
```

浏览器测试使用独立测试数据。以下命令使用 `storage/e2e` 下的 SQLite 测试库：

```powershell
Push-Location frontend
npx playwright install chromium
npm run test:e2e:sqlite
Pop-Location
```

PostgreSQL E2E、API smoke 和排错步骤见 [运行手册](docs/runbook.md)。GitHub Actions 自动执行后端测试、Ruff、TTS 问题数据校验和前端构建。

## 更多文档

- [更新记录](CHANGELOG.md)
- [运行与排错手册](docs/runbook.md)
- [Docker 部署说明](docs/docker-deployment.md)
- [TTS 评测说明](docs/tts-evaluation.md)与[问题反馈流程](docs/tts-feedback.md)
- 版本验收：[v0.5.0](docs/v0.5.0-acceptance.md)、[v0.5.1](docs/v0.5.1-acceptance.md)、[v0.6.0](docs/v0.6.0-acceptance.md)、[v0.7.0](docs/v0.7.0-acceptance.md)、[v0.8.0](docs/v0.8.0-acceptance.md)
- [项目交接记录](docs/PROJECT_MEMORY.md)
