const { execFileSync, spawnSync } = require("node:child_process");
const { existsSync } = require("node:fs");
const { dirname, join } = require("node:path");

let cli;
try {
  const manifest = require.resolve("@tauri-apps/cli/package.json");
  cli = join(dirname(manifest), require(manifest).bin.tauri);
} catch (error) {
  if (error.code !== "MODULE_NOT_FOUND") throw error;
}
if (!cli || !existsSync(cli)) {
  console.error("Tauri CLI is missing. Run `npm install --include=dev` and retry `npm run android:dev`.");
  process.exit(1);
}

const args = process.argv.slice(2);
if (process.platform === "win32") {
  const sdk = process.env.ANDROID_HOME ||= process.env.ANDROID_SDK_ROOT ||
    join(process.env.LOCALAPPDATA, "Android", "Sdk");
  const adb = join(sdk, "platform-tools", "adb.exe");
  const emulator = join(sdk, "emulator", "emulator.exe");
  const needsDevice = !args.some(arg => ["-h", "--help", "-o", "--open"].includes(arg));

  if (needsDevice && existsSync(adb)) {
    const devices = execFileSync(adb, ["devices"], { encoding: "utf8" });
    const online = [...devices.matchAll(/^(\S+)[ \t]+device[ \t]*\r?$/gm)];
    const explicitHost = args.some(arg => arg === "--host" || arg.startsWith("--host="));
    if (online.length === 1 && !explicitHost) {
      // Keep both Vite and hot reload reachable without a shared Wi-Fi network.
      for (const port of ["tcp:1420", "tcp:1421"]) {
        execFileSync(adb, ["-s", online[0][1], "reverse", port, port], { stdio: "inherit" });
      }
      args.unshift("--host", "127.0.0.1");
    } else if (!online.length && existsSync(emulator)) {
      // Tauri keeps waiting if the emulator exits before it registers with adb.
      const check = spawnSync(emulator, ["-accel-check"], { encoding: "utf8" });
      if (check.error) throw check.error;
      if (check.status !== 0) {
        console.error(check.stdout, check.stderr);
        console.error("Enable Windows Hypervisor Platform and reboot, or connect an authorized Android device.");
        process.exit(1);
      }
    }
  }
}

const result = spawnSync(process.execPath, [cli, "android", "dev", ...args], { stdio: "inherit" });
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
