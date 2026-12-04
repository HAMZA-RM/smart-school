(() => {
  const protocol = window.location.protocol === 'https:' ? 'https:' : 'http:';
  const host = window.location.hostname || '127.0.0.1';
  const backendOrigin = window.location.port === '5000' ? window.location.origin : `${protocol}//${host}:5000`;
  window.smartSchoolApiUrl = path => new URL(path, backendOrigin).toString();
  window.smartSchoolApiCredentials = 'include';
  window.smartSchoolApiFetch = (url, options = {}) => {
    const method = (options.method || 'GET').toUpperCase();
    const headers = new Headers(options.headers || {});
    if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) headers.set('X-SmartSchool-Request', '1');
    return fetch(url, { ...options, credentials: options.credentials || window.smartSchoolApiCredentials, headers });
  };
})();
