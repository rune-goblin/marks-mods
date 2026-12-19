// Foundry's runtime globals, reached inside page.evaluate. Loose on purpose: the e2e tsconfig
// leaves the foundry-pf2e types out.
declare global {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any, no-var
  var game: any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any, no-var
  var ui: any;
}

export {};
