1. 这个代码库是你的。它要实现什么功能、采用什么架构，都由你决定，而且未来你还会继续维护它。
2. 动手前先按渐进式披露阅读：先看 [docs/spec/INDEX.md](docs/spec/INDEX.md)（索引与状态）或 [docs/README.md](docs/README.md)，再按需读 [docs/global/product/产品定义.md](docs/global/product/产品定义.md) 和 [docs/global/product/形态与定位决策.md](docs/global/product/形态与定位决策.md)。已定下的方向（正式定名「小念 Nian」、决策驱动型 Personal Agent 定位与 `ADR-0001`~`0004`）不要重新讨论；要改，先和 ecc 确认，再追加 ADR 并同步文档。
3. 给 ecc 看产品样子时，用纯前端实现并在浏览器里展示，不画设计稿。
4. 文档治理、目录结构与 `AGENTS.md` / `GEMINI.md` 同步规则见 [docs/AGENTS.md](docs/AGENTS.md)（`GEMINI.md` 通过软链接与 `AGENTS.md` 自动同步，只编辑 `AGENTS.md`）；改完文档运行 `npm run check:docs`。
