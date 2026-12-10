import { register } from 'node:module';

const loaderSource = `
  export async function load(url, context, nextLoad) {
    const result = await nextLoad(url, context);
    if (result.format === 'module' && url.includes('/src/')) {
      const code = typeof result.source === 'string'
        ? result.source
        : Buffer.from(result.source).toString('utf8');
      return {
        ...result,
        source: code.replaceAll('import.meta.env', 'globalThis.__VITE_ENV__'),
      };
    }
    return result;
  }
`;

globalThis.__VITE_ENV__ = {
  DEV: true,
  VITE_USE_MOCK_API: 'true',
  VITE_API_BASE_URL: 'http://localhost:5000/api/v1',
};

register(`data:text/javascript,${encodeURIComponent(loaderSource)}`);