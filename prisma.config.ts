import "dotenv/config";
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    // Client generation runs during install, when database credentials may be absent.
    url: process.env.DIRECT_URL || process.env.DATABASE_URL,
  },
});
