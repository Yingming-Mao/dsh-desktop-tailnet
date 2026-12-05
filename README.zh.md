# DSH Desktop Tailnet

[English](README.md) · 实验性源码预览 · 非 DeepSeek/Tailscale 官方项目

**当前状态：** 供代码审查和受控测试，不是已验收的稳定版或开箱即用安装包。去个人化候选仍需全新安装与真实设备验收，见[发布门槛](RELEASE_CHECKLIST.md)。

让自己的手机或电脑通过私有 Tailscale HTTPS，访问**正在运行的原 DSH Desktop、原会话和原工具**。不另开 DSH profile，不复制聊天，不维护另一套手机聊天客户端，不自建应用层中转服务器，不使用公网 Funnel。

> 配对授予完整 owner 权限，包括本机文件、命令执行和权限审批。不是只读分享或多人权限隔离。“五分钟一次性”限制的是临时链接，而不是登录后的权限期限。取消配对链接不会注销已配对浏览器。使用前请读 [安全说明](SECURITY.md)。

## 定位与取舍

这是“小而专一”的方案：代理只绑定 `127.0.0.1`、仅限私有 Serve HTTPS、保留 DSH 原生鉴权、用户确认后配对、保守管理路由。不宣称首创、全面更安全或比其他方案更快。[同类项目](RELATED_PROJECTS.md)中，有的具备更完整的设备撤权、移动端样式和中转能力。

主要特点：

- 单一明确的 Tailscale 域名；保留 Host/Origin 和 Cookie 检查，不接管或替换 DSH 的鉴权函数。
- 本机生成 QR；链接使用 256 位随机值、五分钟有效、仅能消费一次。DSH 启动 token 只在本机内存中交换，不返回界面或 agent 工具。
- 未知 Serve 路由拒绝覆盖；只清理有记录且仍能确认归属的根路由，不执行 `serve reset`。
- HTTP/WS 原始流式转发，保留背压与取消清理；不解析聊天消息。
- 诊断只在内存汇总本机代理段的数值，不记录正文、Cookie、请求 URL 或会话 ID。**不代表手机端到端耗时。**
- agent 工具仅可查看状态和暂停，开启/配对由已登录浏览器 owner 确认。它不是对拥有任意 shell 执行权限的 agent 的隔离机制。

## 状态与兼容范围

前身本地版本在 **macOS Desktop + DSH 0.2.2-rc.5** 上运行，用户反馈 iPhone 使用顺畅且可以上传图片。这是单个部署的主观实机反馈，不是性能对照实验，也不代表本去个人化候选已经通过全新环境安装验收。

候选使用新的包身份和存储命名空间，要求显式配置，首次访问默认关闭。精确限定 DSH `0.2.2-rc.5`，测试运行时 Node 24.9+；Windows/Linux、其他 DSH 版本、安装包升级尚未验证。Mac 必须保持运行、唤醒和联网。校园网 NAT 或海外 DERP 仍可能慢；本插件不保证直连。

## 本地配置与安装

未发布 npm，保留 `private: true`。源码仓库：[Yingming-Mao/dsh-desktop-tailnet](https://github.com/Yingming-Mao/dsh-desktop-tailnet)。可以先克隆审查和运行隔离测试，测试不会安装或激活插件：

```bash
git clone https://github.com/Yingming-Mao/dsh-desktop-tailnet.git
cd dsh-desktop-tailnet
npm test
npm run check:release
```

隔离测试不需要安装依赖。保持公开仓库副本未配置，在私有副本中进行下面的配置；不要在工作任务运行中直接替换插件。

1. Mac 和手机先登录自己的 tailnet，并按 Tailscale 要求启用 HTTPS；确认所在网络允许此类远程访问。
2. 在**未安装的私有副本**中编辑 [插件 patch](cordis.patch.yml)，填入真实 `hostname` 和绝对 `tailscalePath`。保持 `legacyTakeover: false`；不要把配置后的文件提交到公开仓库。
3. 由 DSH 配置管理者通过受支持的配置编辑器/经批准的配置包，把该域名加入现有 Connection `trustedHosts`，同时保留原来所有字段和域名。本包故意不自动修改 Connection。不要为了安装而关闭鉴权、使用通配域名，或用示例整块覆盖未知配置。可能打断连接的配置变更应安排在安全时间。
4. 前置条件就绪后，将私有 patch 中的 `disabled` 改为 `false`，通过“插件 → 添加插件”选择该目录，或让 DSH assistant 使用插件管理器安装。读取实际安装结果；若失败、待重启或被覆盖，不算安装生效。不要在有任务运行时强行重启。
5. 新安装的远程访问默认关闭。在“远程访问”中手动开启，确认在线，然后生成配对二维码并确认完整控制权限。手机连接 Tailscale 后扫码；之后收藏不带临时凭证的干净 HTTPS 地址。

不能与前身 `@local/remote-access-plugin` 同时启用：两者占用相同服务/UI/API/Serve 根路由。迁移不是自动升级；应先在维护时间暂停并移除旧包，确认旧路由清理，再安装候选。新存储空间不会自动认领旧的未知路由。回退也通过插件管理器进行，不热编辑正在使用的源码目录。

## 使用、排错与边界

- 刷新状态只读；检查并修复只重试已启用入口；都不会自动配对。
- 重开 DSH 会恢复已保存的开启偏好。若当时 Tailscale 未就绪，可能需要用户再点“检查并修复”；没有独立自动恢复守护程序。
- 隐藏配对页面仅清空显示，已复制链接仍在有效期内；主动取消才提前使未用链接失效。
- 暂停入口会断开远端，但不撤销已签发 Cookie；再次开启后旧有效浏览器仍可能接入。
- 不支持单设备撤权、访客角色、密码登录、设备列表、应用中转、多实例或任意路径挂载。不要同时由外部程序修改同一 Serve 443 根路由；所有权检查无法提供跨进程原子保证。
- 排查慢连接时区分本机代理、实际 Tailscale 路径和手机渲染，不能把本机毫秒级计时当成手机体验。

**本包不包含独立的心跳配置试验，也不包含未部署的核心首屏减载补丁。** 不修改 Gateway 心跳，不自动重启或自更新。此前心跳试验触发过服务中断，因此不把它作为已验证的默认“加速方案”。

测试命令、开发方法和范围见 [英文 README](README.md)、[贡献说明](CONTRIBUTING.md)、[发布清单](RELEASE_CHECKLIST.md)。隔离测试不用真实凭据或 Tailscale 配置；无 DSH 安装时两项运行时检查会跳过，CI 不能替代实机验收。

## 许可

原始代码采用 MIT，由 [Yingming-Mao](https://github.com/Yingming-Mao) 维护；二维码库保留原 MIT 声明。见 [LICENSE](LICENSE)、[第三方声明](THIRD_PARTY_NOTICES.md)。
