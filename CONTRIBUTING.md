# Contributing & Plugin Conventions

本仓库遵循 [NousResearch/hermes-official-plugins](https://github.com/NousResearch/hermes-official-plugins) 的多插件单仓规范：

## 目录与隔离约定

1. **一插件一顶层目录**：每个插件位于仓库根目录下 `<plugin-name>/`，目录名必须与 `<plugin-name>/plugin.yaml` 中的 `name` 字段保持一致（全小写 `kebab-case`）。
2. **完全自包含**：禁止跨插件目录互相 import；每个插件独立维护自己的 `plugin.yaml`、`pyproject.toml`、`README.md`、`LICENSE`、`tests/`。
3. **禁止提交敏感数据或运行产物**：禁止提交真实 token、内网/个人硬编码路径、SQLite 数据文件、`.env`、`__pycache__/`。
4. **多端界面约定**：
   - Agent 侧钩子/工具：`__init__.py`（提供 `register(ctx)`）
   - Hermes Web Dashboard：`dashboard/manifest.json` + `dashboard/plugin_api.py` + `dashboard/dist/index.js`（使用 `window.__HERMES_PLUGIN_SDK__` 与 `window.__HERMES_PLUGINS__.register(...)`）
   - Hermes Desktop：`desktop/plugin.js`（使用 `@hermes/plugin-sdk` ESM，单文件可直接加载）

## 新增插件清单

1. 在仓库根目录创建 `<plugin-name>/`，至少包含：
   - `plugin.yaml`（`name`、`label`、`kind`、`version`、`author`、`homepage`、`description`、`tags`、`provides_tools`、`provides_hooks`）
   - `pyproject.toml`
   - `README.md`
   - `LICENSE`
   - `tests/`
2. 在根目录 [README.md](README.md) 的「插件列表」表格中补充一行记录。
3. 运行本地校验与单元测试：

```bash
# 1. 官方插件校验（manifest、capability probe、desktop surface、security scan）
hermes plugins validate ./<plugin-name>

# 2. 运行插件单元测试
pytest <plugin-name>/tests -q

# 3. 如有 JS 前端文件，做语法校验
node --check <plugin-name>/desktop/plugin.js
node --check <plugin-name>/dashboard/dist/index.js
```

4. 提交后 GitHub Actions（`.github/workflows/validate.yml`）会自动发现所有含 `plugin.yaml` 的顶层目录并在 CI 中执行上述校验。
