# 上岸计划

江苏省公务员考试备考打卡程序，支持多人在线使用。

## 本地运行

```bash
node server.js
```

打开：

```text
http://localhost:3000
```

默认邀请码：

```text
GK2027
```

可通过环境变量修改：

```bash
INVITE_CODE=你的邀请码 PORT=3000 node server.js
```

## 部署到服务器

1. 将整个文件夹上传到云服务器。
2. 确认服务器已安装 Node.js 20 或更高版本。
3. 在项目目录运行：

```bash
INVITE_CODE=你的邀请码 PORT=3000 node server.js
```

4. 使用 Nginx 或宝塔面板反向代理到 `http://127.0.0.1:3000`。
5. 配置 HTTPS 域名后，即可把网址分享给好友。

## Docker 部署

```bash
docker build -t shangan-study .
docker run -d --name shangan-study -p 3000:3000 -e INVITE_CODE=你的邀请码 -v "$PWD/data:/app/data" shangan-study
```

## 部署到 Netlify

Netlify 会自动生成一个 `https://xxxx.netlify.app` 链接，不需要你先购买域名。

1. 将此项目上传到 GitHub。
2. 打开 Netlify，选择 `Add new site` -> `Import an existing project`。
3. 选择这个 GitHub 仓库。
4. 构建设置使用项目中的 `netlify.toml`，不用手动改。
5. 在 Netlify 的环境变量中添加：

```text
INVITE_CODE=你的邀请码
SESSION_SECRET=一串足够长的随机字符
```

6. 部署完成后，Netlify 会给出类似下面的链接：

```text
https://your-site-name.netlify.app
```

这个链接可以直接分享给好友使用。

Netlify 版本使用 Netlify Functions 和 Netlify Blobs 保存账号、学习记录、好友榜和留言。

## 数据说明

用户、学习记录和留言保存在：

```text
data/server-data.json
```

请定期备份 `data` 目录。

如果部署到 Netlify，数据保存在 Netlify Blobs 中，不使用本地 `data` 目录。
