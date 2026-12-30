// Run from the Magic Portfolio checkout with its dependencies installed.
// node /path/to/old-site/docs/export-desktop.mjs /path/to/a/new/output/directory
// Copy the resulting desktop/ directory alongside the old site's images/ directory.
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
  symlinkSync,
  readdirSync,
  rmSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { execFileSync } from "node:child_process";

if (!process.argv[2]) throw Error("Pass an unused output directory.");
const root = process.cwd();
const dest = resolve(process.argv[2], "desktop");
if (existsSync(dest)) throw Error("Output already exists: " + dest);
const project = mkdtempSync(join(tmpdir(), "desktop-export-"));
try {
  console.log("Temporary project:", project);
  const copy = (file) => cpSync(file, join(project, file), { recursive: true });
  const patch = (file, from, to) => {
    const path = join(project, "src", file);
    const original = readFileSync(path, "utf8");
    const result = original.replace(from, to);
    if (result === original) throw Error("Check static export adaptation in " + file);
    writeFileSync(path, result);
  };
  for (const file of [
    "package.json",
    "tsconfig.json",
    "src/components",
    "src/resources",
    "src/utils",
    "src/types",
    "src/app/layout.tsx",
    "src/app/page.tsx",
    "src/app/template.tsx",
    "src/app/not-found.tsx",
    "src/app/api/likes/handlers.ts",
    "src/app/api/views/handlers.ts",
    "src/app/apple-icon.png",
    "src/app/favicon.ico",
    "src/app/about",
    "src/app/gallery",
    "src/app/work",
    "src/app/blog/posts",
  ])
    copy(file);
  if (readdirSync("src/app/blog/posts").some((x) => x.endsWith(".mdx")))
    throw Error("Add static blog routes before publishing posts.");
  symlinkSync(join(root, "node_modules"), join(project, "node_modules"), "dir");
  symlinkSync(join(root, "public"), join(project, "public"), "dir");
  writeFileSync(
    join(project, "next.config.mjs"),
    `export default {
  output:"export", basePath:"/desktop", trailingSlash:true,
  images:{ unoptimized:true },
  sassOptions:{compiler:"modern", silenceDeprecations:["legacy-js-api"]},
  transpilePackages:["next-mdx-remote"],
  // Only the client adapter is used. Keep the Open Graph route factories server-side.
  webpack(config, { webpack }) {
    // No code blocks here. Avoid shipping Prism's dynamic loader for 600 language files.
    config.plugins.push(new webpack.ContextReplacementPlugin(/prismjs[\\\\/]components$/, /a^/));
    config.resolve.alias["@once-ui-system/core/next$"] = process.cwd()+"/node_modules/@once-ui-system/core/dist/next/adapters.js";
    return config;
  }
};`,
  );

  // Reuse the existing site's public assets. The seven figures already use /images/*.png.
  patch("resources/content.tsx", /\/images\/portrait\.jpg/g, "/images/yxy.JPG");
  patch(
    "components/Header.tsx",
    '<Link href="/" onClick={welcome} className={styles.wordmark} aria-label="Xuyan Ye">',
    '<a href="/" className={styles.wordmark} title="Back to classic homepage" aria-label="Back to classic homepage">',
  );
  patch("components/Header.tsx", "</Link>", "</a>");
  for (const file of [
    "components/Header.tsx",
    "components/search/CommandPalette.tsx",
    "components/RouteGuard.tsx",
  ]) {
    patch(file, "usePathname()", '(usePathname()?.replace(/\\/$/, "") || "/")');
  }
  patch(
    "components/search/CommandPalette.tsx",
    "window.location.assign(entry.href);",
    'window.location.assign("/desktop/work/#" + entry.href.split("#")[1]);',
  );
  patch(
    "components/search/CommandPalette.tsx",
    /    if \(routes\["\/blog"\]\) \{[\s\S]*?\n    \}\n/,
    "",
  );
  patch(
    "app/layout.tsx",
    "...Meta.generate({",
    "robots: { index: false },\n    ...Meta.generate({",
  );
  patch(
    "utils/gallerySeo.ts",
    /\$\{baseURL\}\$\{gallery.path\}/g,
    "${baseURL}/desktop${gallery.path}/",
  );
  for (const page of ["", "about/", "work/", "gallery/"]) {
    const file = "app/" + page + "page.tsx";
    patch(file, /path: (home|about|work|gallery)\.path,/g, 'path: "/desktop/' + page + '",');
    patch(file, /path=\{(home|about|work|gallery)\.path\}/g, 'path="/desktop/' + page + '"');
    patch(file, /\$\{baseURL\}\$\{(about|gallery)\.path\}/g, "${baseURL}/desktop/about/");
    patch(
      file,
      /`\/api\/og\/generate\?title=\$\{encodeURIComponent\([^)]*\)\}`/g,
      '"/images/yxy.JPG"',
    );
  }
  execFileSync(
    process.execPath,
    [join(root, "node_modules/next/dist/bin/next"), "build", "--webpack"],
    {
      cwd: project,
      stdio: "inherit",
      env: { ...process.env, NEXT_TELEMETRY_DISABLED: "1" },
    },
  );
  const out = join(project, "out");
  mkdirSync(dest, { recursive: true });
  for (const file of readdirSync(out)) {
    if (
      [
        "about",
        "gallery",
        "work",
        "apple-icon.png",
        "favicon.ico",
        "index.html",
        "index.txt",
      ].includes(file) ||
      file.startsWith("__next.")
    ) {
      cpSync(join(out, file), join(dest, file), { recursive: true });
    }
  }
  cpSync(join(out, "_next/static"), join(dest, "_next/static"), { recursive: true });
  writeFileSync(
    join(dest, "credits.txt"),
    "Xuyan Ye’s desktop adapts Magic Portfolio by Once UI with custom windows, notes and gallery.\nhttps://once-ui.com/products/magic-portfolio\n\n" +
      readFileSync("LICENSE", "utf8")
        .replace(/\r\n/g, "\n")
        .replace(/[ \t]+$/gm, "")
        .trimEnd() +
      "\n",
  );
  console.log("Desktop exported to", dest);
} finally {
  // Only this invocation's scratch build is disposable. Never replace the live site.
  rmSync(project, { recursive: true, force: true });
}
