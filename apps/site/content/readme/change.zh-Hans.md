---
title: 修改 HotERP
description: HotERP 的定义在哪里，以及怎样检查一处改动。
---

HotERP 是一个元数据应用，建立在开源平台 [ObjectStack](https://github.com/objectstack-ai/objectstack) 上。对象、界面、权限和规则都是 `src/` 下带类型的文件，平台把它们变成数据库、API 和用户界面。在文件里加一个字段，这三处就都有了。

**AI 编程助手也能做。** 它在仓库里能找到规则（`AGENTS.md`）和平台的技能（`.claude/skills/`）。在运行中的 HotERP 里，管理员可以在**应用搭建**里添加字段。有了第一次这样的修改之后，管理员的助手也可以起草后面的修改，前提是[通过登录方式连接](/zh-Hans/docs/basics/agents)；起草的内容由人在应用搭建里发布。这样做的修改与 HotERP 自己的文件分开保存，所以更新之后它们还在。

菜单里的**首页 › 源代码**，会把每个人带到自己所用版本的源代码。如果你把修改过的 HotERP 交给别人，或者为别人托管，请在 [`src/apps/source-code.ts`](https://github.com/objectstack-ai/hoterp/blob/main/src/apps/source-code.ts) 里填上你自己的源代码地址。

```
src/objects/       物料、仓库、出入库单、盘点单、台账……
src/actions/       过账、冲销、分配批次、载入库存……
src/logic/         按钮、保存时的检查和定时任务做的事，都是普通的 TypeScript 函数
src/views/  src/pages/  src/dashboards/  src/reports/      大家看到的界面
src/security/      岗位，以及每个岗位能做什么
src/docs/          用户手册
docs/stages/       每个阶段的设计和算例
```

```bash
pnpm verify            # 校验、代码检查、类型、构建、记录权限、测试：提交 pull request 之前运行
pnpm test:postgres     # 多人同时操作，在 PostgreSQL 上运行
pnpm test:browser      # 走一遍各个界面
```

后两条命令需要一个 PostgreSQL 服务器：见 [`test/kit`](https://github.com/objectstack-ai/hoterp/blob/main/test/kit/README.md)（英文）。
