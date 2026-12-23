"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.writeGroupWorkspaceFile = writeGroupWorkspaceFile;
const fs = __importStar(require("fs/promises"));
const path = __importStar(require("path"));
const jsonc_parser_1 = require("jsonc-parser");
/**
 * Writes the workspace file used to open a whole group in one new window, since
 * VS Code can only open several folders together through such a file. Each group
 * keeps its own file, and settings saved in it by the user are preserved.
 */
async function writeGroupWorkspaceFile(storageDirectory, group, projects) {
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
async function readWorkspaceFile(filePath) {
    try {
        const parsed = (0, jsonc_parser_1.parse)(await fs.readFile(filePath, "utf8"));
        return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)
            ? parsed
            : {};
    }
    catch (error) {
        if (error instanceof Error && "code" in error && error.code === "ENOENT") {
            return {};
        }
        throw error;
    }
}
/** The file name is shown as the window title, so stay close to the original. */
function toFileName(name) {
    const safe = name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_").replace(/[. ]+$/, "").slice(0, 80);
    return safe || "group";
}
//# sourceMappingURL=groupWorkspace.js.map