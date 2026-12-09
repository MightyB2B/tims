import { defineConfig } from "drizzle-kit";

export default defineConfig({
  dialect: "sqlite",
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dbCredentials: { url: `${process.env.TIMS_DATA_DIR ?? "./data"}/tims.db` },
  strict: true,
});
