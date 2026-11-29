process.env.NODE_ENV = "development";

const { build, loadEnv } = await import("vite");

const source = loadEnv(
  "development",
  process.cwd(),
  "VITE_"
);

for (const [key, value] of Object.entries(source)) {
  if (process.env[key] === undefined) {
    process.env[key] = value;
  }
}

await build({
  mode: "local-build"
});
