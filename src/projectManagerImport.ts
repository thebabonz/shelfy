import * as crypto from "crypto";
import { NodeData, ProjectNodeData, RootData } from "./model";
import { getProjectPathKey, normalizeProjectPath } from "./store";

/**
 * Converts a Project Manager export, turning tags into folders. Shelfy saves each
 * path once, so a project with several tags goes into the folder of its first tag.
 */
export function convertProjectManagerData(entries: unknown[]): RootData {
  const seenPaths = new Set<string>();
  const untagged: ProjectNodeData[] = [];
  const projectsByTag = new Map<string, ProjectNodeData[]>();

  entries.forEach((value, index) => {
    const entry = (value ?? {}) as { name?: unknown; rootPath?: unknown; tags?: unknown };
    const name = readText(entry.name);
    const rootPath = readText(entry.rootPath);
    if (!name || !rootPath) {
      throw new Error(`Project Manager entry ${index + 1} has no name or path.`);
    }

    const projectPath = normalizeProjectPath(rootPath);
    const pathKey = getProjectPathKey(projectPath);
    if (seenPaths.has(pathKey)) {
      return;
    }
    seenPaths.add(pathKey);

    const project: ProjectNodeData = {
      kind: "project",
      id: crypto.randomUUID(),
      name,
      projectPath,
      scripts: []
    };

    const tag = Array.isArray(entry.tags) ? entry.tags.map(readText).find(Boolean) : undefined;
    if (!tag) {
      untagged.push(project);
      return;
    }

    const tagged = projectsByTag.get(tag);
    if (tagged) {
      tagged.push(project);
    } else {
      projectsByTag.set(tag, [project]);
    }
  });

  const groups = [...projectsByTag].map(
    ([tag, projects]): NodeData => ({
      kind: "group",
      id: crypto.randomUUID(),
      name: tag,
      children: projects
    })
  );

  return { version: 2, children: [...untagged, ...groups] };
}

function readText(value: unknown): string | undefined {
  return typeof value === "string" ? value.trim() || undefined : undefined;
}
