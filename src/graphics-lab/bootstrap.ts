const originalConsoleError = console.error.bind(console);

console.error = (...args: unknown[]) => {
  const message = String(args[0] ?? '');
  if (message.startsWith('THREE.WebGLRenderer:')) return;
  originalConsoleError(...args);
};

try {
  await import('./main.js');
} catch (error) {
  if (!(error instanceof Error) || error.message !== 'WebGL renderer could not be initialized') throw error;
} finally {
  console.error = originalConsoleError;
}
