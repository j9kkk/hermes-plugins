# Contributing & Plugin Conventions

本仓库遵循 [NousResearch/hermes-official-plugins](https://github.com/NousResearch/hermes-official-plugins) 的多插件单仓结构，并全面执行 [Hermes Plugin Development & Market Specification](docs/PLUGIN_SPEC.md) 标准，确保每个插件开箱即符合 **Hermes Desktop / Hermes Market** 上架展示要求（含 2:1 封面、UI 截图画廊、完整文档与合规披露）。

## 核心规范速览

完整细则请务必阅读 [docs/PLUGIN_SPEC.md](docs/PLUGIN_SPEC.md)：

1. **一插件一顶层目录**：目录名 `<plugin-name>/` 必须与 `plugin.yaml` 的 `name` 一致（全小写 `kebab-case`）。
2. **完全自包含**：禁止跨插件目录互相 import；每个插件独立维护 `plugin.yaml`、`catalog.yaml`、`pyproject.toml`、`README.md`、`CHANGELOG.md`、`LICENSE`、`assets/`、`tests/`。
3. **Manifest v2 必填**：`plugin.yaml` 必须声明 `manifest_version: 2`、`version`、`kind`、`description`、`author`、`license`、`homepage`、`requires_hermes`、`tags`、`provides_*` 与 `config_schema`。
4. **视觉素材标准（`assets/`）**：
   - 封面图：`assets/banner.webp`（优先）或 `assets/banner.png`，**严格 2:1 比例**（推荐 `1600×800` 或 `1200×600`）。
   - 截图画廊：带 Desktop / Dashboard 界面的插件必须提供 `assets/screenshots/*.png`（1–6 张，使用脱敏示例数据）。
5. **Marketplace 兼容文档（`README.md`）**：
   - 纯标准 Markdown（禁止 raw HTML 标签）；
   - 相对路径引用 `assets/banner.*` 与 `assets/screenshots/*`；
   - 必须包含 **Data & Permissions / Disclosure（数据与权限披露）** 章节（Admission Rule #13）。
6. **Hermes Market 上架清单（`catalog.yaml`）**：
   - 与官方 `NousResearch/hermes-agent/plugin-catalog/README.md` Schema 100% 对齐；
   - `description` 必须包含 `Disclosure — ...`；
   - `image`、`screenshots`、`docs_url` 使用 GitHub 原始地址，提交官方 PR 前运行 `scripts/gen-catalog-entry.py` 自动绑定精确 40 位 commit SHA。
7. **禁止提交敏感数据或运行产物**：禁止提交真实 token、私密路径、SQLite 数据文件、`.env`、`__pycache__/`、`node_modules/`、二进制可执行文件。
8. **源码与本机运维脚本边界**：对齐官方 `hermes-official-plugins` 范式，带 UI 的插件可将可读源码（如 `ui-src/`）、纯构建脚本（如 `scripts/build-ui.mjs`）和 `package.json` 与构建产物放在插件目录内同 commit 提交，便于官方审计复现；但本机热更新、软链安装、SSH 同步、发版推送等运维脚本必须放在根仓库 `scripts/dev/`，**严禁放入 `<plugin-name>/`**（避免被装入用户目录或触发官方 Admission Rule #3 / #7 / #9 安全扫描告警）。
9. **Git Tag、GitHub Release 与分支历史约束**：
   - **仅官方收录后打 Tag**：只有当版本被 **Hermes 官方 Market（`NousResearch/hermes-agent/plugin-catalog`）正式合并收录**后，才对该收录的精确 commit SHA 打永久附注 tag（`<plugin-name>-vX.Y.Z`）并推送远端；**未获官方收录的版本一律不打 tag、不发 Release**。
   - **打 Tag 后同步发布 GitHub Release**：tag 推送完成后，立即基于该 tag 发布对应的 GitHub Release 以保留版本更新说明——内容需**站在最终用户视角**清晰描述新增能力、交互体验变化、问题修复与升级注意事项（避免直接堆砌内部 commit 记录），并**辅以脱敏 UI 截图**直观展示核心界面与交互变化。
   - **已收录历史不可变**：`main` 分支保持纯前向追加，**严禁对已推送历史执行 `rebase` / `reset --hard` + `force push`**；已收录版本的 tag **严禁删除或强制移动**，确保官方目录钉死的 40 位 SHA 始终可达、不被 GitHub GC 回收（特性分支在合入前可自由 rebase，合入 `main` 后删除不影响用户安装）。

## 新增插件检查清单

1. 在仓库根目录创建 `<plugin-name>/`，包含以下必需文件：
   - `plugin.yaml`（Manifest v2）
   - `catalog.yaml`（Hermes Market 上架模板）
   - `pyproject.toml`
   - `README.md`（含封面、截图、安装、配置表、Disclosure 披露）
   - `CHANGELOG.md`
   - `LICENSE`
   - `assets/banner.webp`（2:1 封面）与 `assets/screenshots/*.png`（UI 插件 1–6 张）
   - `tests/test_*.py`
2. 在根目录 [README.md](README.md) 的「插件列表」表格中补充一行记录。
3. 运行完整本地校验：

```bash
# 1. 仓库规范校验（目录、Manifest v2、2:1 封面、截图、README 披露、catalog.yaml）
python3 scripts/check-plugin-spec.py <plugin-name>

# 2. 官方插件校验（manifest、capability probe、desktop surface、security scan、isolation audit）
hermes plugins validate ./<plugin-name> --install-deps

# 3. Python 单元测试
pytest <plugin-name>/tests -q

# 4. JS 前端语法与 UI 单测（如有）
node --check <plugin-name>/desktop/plugin.js
node --check <plugin-name>/dashboard/dist/index.js
node --test <plugin-name>/tests/ui/*.test.mjs
```

4. 推送至 `main` 后，生成精确 SHA 绑定的官方目录 YAML 以提交到 `NousResearch/hermes-agent/plugin-catalog/<plugin-name>.yaml`：

```bash
python3 scripts/gen-catalog-entry.py <plugin-name> --out /tmp/<plugin-name>.yaml
```

5. **待官方 Catalog PR 正式合并收录后**，再对该收录 commit 打永久附注 tag，并立即关联该 tag 发布 GitHub Release（以用户视角说明功能与体验变化，并附脱敏 UI 截图；未收录前不打 tag、不发 Release）：

```bash
git tag -a <plugin-name>-vX.Y.Z <pinned-sha> -m "<Plugin Title> vX.Y.Z"
git push origin <plugin-name>-vX.Y.Z
# 随后基于 <plugin-name>-vX.Y.Z 发布 GitHub Release（含面向用户的更新说明与 UI 截图）
```

6. GitHub Actions（`.github/workflows/validate.yml`）会在每次 Push / PR 时自动发现所有顶层插件并运行上述全部校验。
