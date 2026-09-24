# web-shared

idex、llmx 共用的 Vue 组件、组合式函数与主题，作为 `file:` 依赖引入。

## 编译

```bash
cd lib/web-shared
npm install
npm run build
npm test
```

## 接入

```json
"@toolx/web-shared": "file:../../lib/web-shared"
```

```js
import { WorkspaceShell, ServiceTable, LogView } from '@toolx/web-shared'
import '@toolx/web-shared/style.css'
```
