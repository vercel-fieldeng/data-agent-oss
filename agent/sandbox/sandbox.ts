import { defaultBackend, defineSandbox } from "eve/sandbox";

import { createDatabaseImage, DATABASE_VERSION } from "../lib/database";

export default defineSandbox({
  backend: defaultBackend({
    docker: { networkPolicy: "deny-all" },
    microsandbox: { networkPolicy: "deny-all" },
    vercel: { networkPolicy: "deny-all" },
  }),
  revalidationKey: () => DATABASE_VERSION,
  async bootstrap(context) {
    const sandbox = await context.use();
    await sandbox.writeBinaryFile({
      path: "compass.db",
      content: createDatabaseImage(),
    });
  },
});
