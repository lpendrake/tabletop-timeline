// React reads this global to decide whether to warn about updates outside act().
// Tests that render with createRoot set it to true.
declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined;
}

export {};
