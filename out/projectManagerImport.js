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
exports.convertProjectManagerData = convertProjectManagerData;
const crypto = __importStar(require("crypto"));
const store_1 = require("./store");
/**
 * Converts a Project Manager export, turning tags into folders. Shelfy saves each
 * path once, so a project with several tags goes into the folder of its first tag.
 */
function convertProjectManagerData(entries) {
    const seenPaths = new Set();
    const untagged = [];
    const projectsByTag = new Map();
    entries.forEach((value, index) => {
        const entry = (value ?? {});
        const name = readText(entry.name);
        const rootPath = readText(entry.rootPath);
        if (!name || !rootPath) {
            throw new Error(`Project Manager entry ${index + 1} has no name or path.`);
        }
        const projectPath = (0, store_1.normalizeProjectPath)(rootPath);
        const pathKey = (0, store_1.getProjectPathKey)(projectPath);
        if (seenPaths.has(pathKey)) {
            return;
        }
        seenPaths.add(pathKey);
        const project = {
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
        }
        else {
            projectsByTag.set(tag, [project]);
        }
    });
    const groups = [...projectsByTag].map(([tag, projects]) => ({
        kind: "group",
        id: crypto.randomUUID(),
        name: tag,
        children: projects
    }));
    return { version: 2, children: [...untagged, ...groups] };
}
function readText(value) {
    return typeof value === "string" ? value.trim() || undefined : undefined;
}
//# sourceMappingURL=projectManagerImport.js.map