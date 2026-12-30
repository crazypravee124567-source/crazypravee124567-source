#!/usr/bin/env node

import { resolve } from "node:path";
import { loadConfig, readFlag, repositoryRoot } from "./lib/config.mjs";
import { generateBentoHeroAssets } from "./lib/bento-hero.mjs";
import { generateBentoReadme } from "./lib/bento-readme.mjs";

const repoCountFlag = readFlag("--repos");
const repoCount = repoCountFlag ? Number(repoCountFlag) : 60;
const photoPath = readFlag("--photo");

try {
  const config = await loadConfig(readFlag("--config"));
  const manifest = await generateBentoHeroAssets({
    config,
    outputDirectory: resolve(repositoryRoot, "assets/hero"),
    repoCount: Number.isFinite(repoCount) && repoCount > 0 ? Math.floor(repoCount) : 60,
    photoPath
  });
  await generateBentoReadme({
    config,
    manifest,
    readmePath: resolve(repositoryRoot, "README.md")
  });
  console.log(`Bento profile generated successfully (asset version ${manifest.version}).`);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
