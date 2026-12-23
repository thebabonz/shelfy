import * as fs from "fs/promises";
import * as path from "path";
import { parse } from "jsonc-parser";
import { GroupNodeData, ProjectNodeData } from "./model";

/**
 * Writes the workspace file used to open a whole group in one new window, since
 * VS Code can only open several folders together through such a file. Each group
 * keeps its own file, and settings saved in it by the user are preserved.
 */
export async function writeGroupWorkspaceFile(
  storageDirectory: string,
  group: GroupNodeData,
  projects: ProjectNodeData[]
): Promise<string> {
  const directory = path.join(storageDirectory, "workspaces", toFileName(group.id));
  const filePath = path.join(directory, `${toFileName(group.name)}.code-workspace`);
  await fs.mkdir(directory, { recursive: true });

  const content = {
    ...(await readWorkspaceFile(filePath)),
    folders: projects.map((project) => ({ name: project.name, path: project.projectPath }))
  };
  await fs.writeFile(filePath, JSON.stringify(content, null, 2), "utf8");
  return filePath;
}

async function readWorkspaceFile(filePath: string): Promise<Record<string, unknown>> {
  try {
    const parsed: unknown = parse(await fs.readFile(filePath, "utf8"));
    return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      return {};
    }
    throw error;
  }
}

/** The file name is shown as the window title, so stay close to the original. */
function toFileName(name: string): string {
  const safe = name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_").replace(/[. ]+$/, "").slice(0, 80);
  return safe || "group";
}
