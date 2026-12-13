/* eslint-env browser */
// Collect a second source of interaction evidence in the active browser tab.
function recordStep(step) {
  const attempt = new URLSearchParams(window.location.search).get('run');
  if (!attempt) return;
  const steps = JSON.parse(window.sessionStorage.getItem(attempt) || '[]');
  steps.push(step);
  window.sessionStorage.setItem(attempt, JSON.stringify(steps));
}

recordStep(window.location.pathname);
