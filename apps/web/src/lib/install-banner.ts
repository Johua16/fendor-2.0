// Where the "Install Fendora" banner may appear.  Vendor and admin workspaces
// have their own bottom navigation, and the banner must never sit over payment.
export const showsInstallBanner = (path: string) => !/^\/(admin|vendor)(\/|$)/.test(path) && !/\/checkout(\/|$)/.test(path);
