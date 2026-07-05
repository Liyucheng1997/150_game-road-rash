import { defineConfig } from 'vite';

// 让 dev server 遵循外部注入的 PORT（预览器会分配端口），否则回落到 5173
export default defineConfig({
  server: {
    host: '0.0.0.0',
    port: Number(process.env.PORT) || 5173,
  },
});
