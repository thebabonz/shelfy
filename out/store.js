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
exports.ProjectStore = void 0;
exports.normalizeProjectPath = normalizeProjectPath;
exports.getProjectPathKey = getProjectPathKey;
exports.findGroup = findGroup;
exports.findProjectByPath = findProjectByPath;
exports.findCommonBasePath = findCommonBasePath;
exports.getRebaseCandidates = getRebaseCandidates;
exports.requireRebaseCandidates = requireRebaseCandidates;
exports.rebasePath = rebasePath;
const crypto = __importStar(require("crypto"));
const path = __importStar(require("path"));
const fs = __importStar(require("fs/promises"));
const personalization_1 = require("./personalization");
const projectColor_1 = require("./projectColor");
const projectScriptState_1 = require("./projectScriptState");
const config_1 = require("./config");
const treeBehavior_1 = require("./treeBehavior");
const STORAGE_KEY = "shelfy.data.v2";
const LEGACY_STORAGE_KEY = "globalProjects.data.v2";
const GLOBAL_STORAGE_FILE = "shelfy-data.json";
class ProfileDataStorage {
    constructor(context) {
        this.context = context;
    }
    async read() {
        const stored = this.context.globalState.get(STORAGE_KEY);
        const legacy = this.context.globalState.get(LEGACY_STORAGE_KEY);
        if (isEmptyRootData(stored) && hasRootChildren(legacy)) {
            return legacy;
        }
        return (stored ??
            legacy ?? {
            version: 2,
            children: []
        });
    }
    async write(data) {
        await this.context.globalState.update(STORAGE_KEY, data);
        await this.context.globalState.update(LEGACY_STORAGE_KEY, undefined);
    }
}
class DamagedStorageError extends Error {
    constructor(filePath) {
        super(`The Shelfy data file is damaged: "${filePath}".`);
    }
}
/** Checks only the shape the tree needs; stricter rules apply to imported files. */
function isReadableRootData(value) {
    const root = value;
    return typeof root === "object" && root !== null && root.version === 2 && areReadableNodes(root.children);
}
function areReadableNodes(value) {
    return (Array.isArray(value) &&
        value.every((node) => typeof node === "object" &&
            node !== null &&
            typeof node.id === "string" &&
            typeof node.name === "string" &&
            (node.kind === "group"
                ? areReadableNodes(node.children)
                : node.kind === "project" && typeof node.projectPath === "string")));
}
class GlobalDataStorage {
    constructor(context) {
        this.context = context;
    }
    getDataFilePath() {
        return path.join(this.context.globalStorageUri.fsPath, GLOBAL_STORAGE_FILE);
    }
    async read() {
        const filePath = this.getDataFilePath();
        let content;
        try {
            content = await fs.readFile(filePath, "utf-8");
        }
        catch (error) {
            if (error instanceof Error && "code" in error && error.code === "ENOENT") {
                return {
                    version: 2,
                    children: []
                };
            }
            throw error;
        }
        let data;
        try {
            data = JSON.parse(content);
        }
        catch {
            throw new DamagedStorageError(filePath);
        }
        if (!isReadableRootData(data)) {
            throw new DamagedStorageError(filePath);
        }
        return data;
    }
    /** Moves an unreadable data file aside, returning where it went. */
    async setAsideDamagedFile() {
        const filePath = this.getDataFilePath();
        const backupPath = `${filePath}.damaged-${Date.now()}`;
        await fs.rename(filePath, backupPath);
        return backupPath;
    }
    async write(data) {
        const filePath = this.getDataFilePath();
        const content = JSON.stringify(data, null, 2);
        // Replace the file in one step, so a crash or another window reading at the
        // same time never sees it half written.
        const temporaryPath = `${filePath}.${crypto.randomUUID()}.tmp`;
        try {
            await fs.writeFile(temporaryPath, content, "utf-8");
            await fs.rename(temporaryPath, filePath);
        }
        catch (error) {
            await fs.rm(temporaryPath, { force: true });
            throw error;
        }
    }
}
class ProjectStore {
    constructor(context) {
        this.context = context;
        this.pending = Promise.resolve();
        this.currentMode = (0, config_1.getStorageMode)();
        this.storage = this.createStorage(this.currentMode);
    }
    createStorage(mode) {
        return mode === "global" ? new GlobalDataStorage(this.context) : new ProfileDataStorage(this.context);
    }
    /**
     * Loads the saved items. Never throws, so the extension always starts: returns
     * a message for the user when the items could not be loaded.
     */
    async initialize() {
        try {
            this.cachedData = await this.storage.read();
            return undefined;
        }
        catch (error) {
            this.cachedData = { version: 2, children: [] };
            const message = error instanceof Error ? error.message : "Unknown error";
            if (error instanceof DamagedStorageError && this.storage instanceof GlobalDataStorage) {
                try {
                    const backupPath = await this.storage.setAsideDamagedFile();
                    return `${message} Shelfy started with an empty list and kept the damaged file as "${backupPath}".`;
                }
                catch {
                    // Fall through: with the file still in place, changes are refused
                    // rather than saved over it.
                }
            }
            return `Shelfy could not load your saved projects. ${message}`;
        }
    }
    read() {
        if (!this.cachedData) {
            throw new Error("ProjectStore not initialized. Call initialize() first.");
        }
        return this.cachedData;
    }
    exportData() {
        return structuredClone(this.read());
    }
    async importData(data) {
        const normalized = normalizeRootData(data);
        await this.write(normalized);
        return normalized;
    }
    async write(data) {
        await this.enqueue(() => this.persist(data));
    }
    /**
     * Picks up changes saved by other windows. Returns whether anything changed.
     */
    async reload() {
        return this.enqueue(async () => {
            const latest = structuredClone(await this.storage.read());
            if (JSON.stringify(latest) === JSON.stringify(this.cachedData)) {
                return false;
            }
            this.cachedData = latest;
            return true;
        });
    }
    /**
     * Applies a change to a copy of the *stored* data rather than the cache: other
     * windows write to the same storage, and saving a stale cache would discard
     * their changes. The cache only advances once the change has been saved.
     */
    async mutate(change) {
        return this.enqueue(async () => {
            const data = structuredClone(await this.storage.read());
            const result = change(data);
            await this.persist(data);
            return result;
        });
    }
    async persist(data) {
        await this.storage.write(data);
        this.cachedData = data;
    }
    /** Runs storage operations one at a time, so none reads halfway through another. */
    enqueue(operation) {
        const result = this.pending.then(operation);
        this.pending = result.catch(() => undefined);
        return result;
    }
    /**
     * Switches to the configured storage. Items are copied over only when the new
     * storage is empty: anything already there may belong to another profile, so it
     * is used as is. The previous storage is left untouched either way.
     */
    async migrateStorageIfNeeded() {
        return this.enqueue(async () => {
            const nextMode = (0, config_1.getStorageMode)();
            if (nextMode === this.currentMode) {
                return "unchanged";
            }
            const nextStorage = this.createStorage(nextMode);
            const existing = structuredClone(await nextStorage.read());
            const useExisting = existing.children.length > 0;
            const data = useExisting ? existing : structuredClone(await this.storage.read());
            if (!useExisting) {
                await nextStorage.write(data);
            }
            this.currentMode = nextMode;
            this.storage = nextStorage;
            this.cachedData = data;
            return useExisting ? "usedExisting" : "copied";
        });
    }
    getNode(nodeId) {
        return findNodeById(this.read().children, nodeId);
    }
    getParentGroupId(nodeId) {
        const result = findParentGroupIdForNode(this.read().children, nodeId);
        return result.found ? result.parentId : undefined;
    }
    async addGroup(name, parentGroupId) {
        return this.mutate((data) => {
            const group = {
                kind: "group",
                id: crypto.randomUUID(),
                name: requireName(name),
                children: []
            };
            if (!parentGroupId) {
                data.children.push(group);
            }
            else {
                const parent = findGroup(data.children, parentGroupId);
                if (!parent) {
                    throw new Error("Parent group not found.");
                }
                parent.children.push(group);
            }
            return group;
        });
    }
    async renameGroup(groupId, newName) {
        return this.mutate((data) => {
            const group = findGroup(data.children, groupId);
            if (!group) {
                throw new Error("Group not found.");
            }
            group.name = requireName(newName);
        });
    }
    async renameProject(projectId, newName) {
        return this.mutate((data) => {
            const project = findProjectById(data.children, projectId);
            if (!project) {
                throw new Error("Project not found.");
            }
            project.name = requireName(newName);
        });
    }
    async updateProjectPath(projectId, projectPath) {
        return this.mutate((data) => {
            const project = findProjectById(data.children, projectId);
            if (!project) {
                throw new Error("Project not found.");
            }
            const normalized = normalizeProjectPath(projectPath);
            const existing = findProjectByPath(data.children, normalized);
            if (existing && existing.id !== projectId) {
                throw new Error(`That project is already saved as "${existing.name}".`);
            }
            project.projectPath = normalized;
        });
    }
    async setNodePersonalization(nodeId, personalization) {
        return this.mutate((data) => {
            const node = findNodeById(data.children, nodeId);
            if (!node) {
                throw new Error("Item not found.");
            }
            node.personalization = cloneNodePersonalization(personalization);
        });
    }
    async addProject(input) {
        return this.mutate((data) => {
            const normalized = normalizeProjectPath(input.projectPath);
            const existing = findProjectByPath(data.children, normalized);
            if (existing) {
                throw new Error(`That project is already saved as "${existing.name}".`);
            }
            const project = {
                kind: "project",
                id: crypto.randomUUID(),
                name: requireName(input.name),
                projectPath: normalized,
                scripts: []
            };
            if (!input.parentGroupId) {
                data.children.push(project);
            }
            else {
                const parent = findGroup(data.children, input.parentGroupId);
                if (!parent) {
                    throw new Error("Parent group not found.");
                }
                parent.children.push(project);
            }
            return project;
        });
    }
    async addProjectScripts(projectId, scripts) {
        return this.mutate((data) => {
            const project = findProjectById(data.children, projectId);
            if (!project) {
                throw new Error("Project not found.");
            }
            const added = (0, projectScriptState_1.addProjectScriptsToProject)(project, scripts);
            return added;
        });
    }
    async updateProjectScript(projectId, scriptId, nextScript) {
        return this.mutate((data) => {
            const project = findProjectById(data.children, projectId);
            if (!project) {
                throw new Error("Project not found.");
            }
            const updated = (0, projectScriptState_1.updateProjectScriptInProject)(project, scriptId, nextScript);
            return updated;
        });
    }
    async removeProjectScript(projectId, scriptId) {
        return this.mutate((data) => {
            const project = findProjectById(data.children, projectId);
            if (!project) {
                throw new Error("Project not found.");
            }
            const scripts = project.scripts ?? [];
            const index = scripts.findIndex((script) => script.id === scriptId);
            if (index < 0) {
                throw new Error("Script not found.");
            }
            scripts.splice(index, 1);
        });
    }
    async moveProjectScript(projectId, scriptId, targetIndex) {
        return this.mutate((data) => {
            const project = findProjectById(data.children, projectId);
            if (!project) {
                throw new Error("Project not found.");
            }
            const scripts = project.scripts ?? [];
            const index = scripts.findIndex((script) => script.id === scriptId);
            if (index < 0) {
                throw new Error("Script not found.");
            }
            const [script] = scripts.splice(index, 1);
            const clampedIndex = Math.max(0, Math.min(targetIndex, scripts.length));
            scripts.splice(clampedIndex, 0, script);
        });
    }
    async removeNode(nodeId) {
        return this.mutate((data) => {
            const removed = removeNodeRecursive(data.children, nodeId);
            if (!removed) {
                throw new Error("Item not found.");
            }
        });
    }
    /**
     * `oldBasePath` is the folder `newBasePath` stands in for: one of
     * `getRebaseCandidates`, defaulting to the deepest.
     */
    async cloneGroupWithNewBase(groupId, newName, newBasePath, oldBasePath) {
        return this.mutate((data) => {
            const group = findGroup(data.children, groupId);
            if (!group) {
                throw new Error("Group not found.");
            }
            const candidates = requireRebaseCandidates(collectProjectPathsFromGroup(group));
            const replacedBase = oldBasePath === undefined
                ? candidates[0]
                : candidates.find((candidate) => getProjectPathKey(candidate) === getProjectPathKey(oldBasePath));
            if (!replacedBase) {
                throw new Error(`"${oldBasePath}" does not contain every project in this group.`);
            }
            const normalizedNew = normalizeProjectPath(newBasePath);
            const cloned = deepCloneGroupWithRebase(group, replacedBase, normalizedNew, requireName(newName));
            assertClonedProjectPathsAreAvailable(data.children, cloned);
            const parentResult = findParentGroupIdForNode(data.children, groupId);
            if (!parentResult.found) {
                throw new Error("Group not found in tree.");
            }
            if (parentResult.parentId === undefined) {
                data.children.push(cloned);
            }
            else {
                const parent = findGroup(data.children, parentResult.parentId);
                if (!parent) {
                    throw new Error("Parent group not found.");
                }
                parent.children.push(cloned);
            }
            return { group: cloned, replacedBase };
        });
    }
    async moveNode(nodeId, targetGroupId, targetIndex) {
        return this.mutate((data) => moveNodeInTree(data, nodeId, targetGroupId, targetIndex));
    }
    /**
     * Moves a node next to another node, or into a group. Returns whether anything
     * changed; nothing is saved when the node is already there.
     */
    async placeNode(nodeId, placement) {
        return this.enqueue(async () => {
            const data = structuredClone(await this.storage.read());
            const destination = (0, treeBehavior_1.resolvePlacement)(data.children, nodeId, placement);
            if (!destination) {
                this.cachedData = data;
                return false;
            }
            moveNodeInTree(data, nodeId, destination.parentGroupId, destination.targetIndex);
            await this.persist(data);
            return true;
        });
    }
}
exports.ProjectStore = ProjectStore;
/** `targetIndex` addresses the target container once the node has been taken out. */
function moveNodeInTree(data, nodeId, targetGroupId, targetIndex) {
    // Validate and resolve the destination before touching the tree.
    const node = findNodeById(data.children, nodeId);
    if (!node) {
        throw new Error("Dragged item not found.");
    }
    if (node.kind === "group" && targetGroupId && containsGroup(node, targetGroupId)) {
        throw new Error("Cannot move a group into itself or one of its children.");
    }
    // Splicing mutates these arrays in place, so the reference stays valid
    // across the extraction below.
    const targetArray = targetGroupId
        ? findGroup(data.children, targetGroupId)?.children
        : data.children;
    if (!targetArray) {
        throw new Error("Drop target group not found.");
    }
    const extracted = extractNode(data.children, nodeId);
    if (!extracted) {
        throw new Error("Dragged item not found.");
    }
    const clampedIndex = Math.max(0, Math.min(targetIndex, targetArray.length));
    targetArray.splice(clampedIndex, 0, extracted.node);
}
/** Blank names are refused on import, so they must never be saved either. */
function requireName(name) {
    const trimmed = name.trim();
    if (trimmed.length === 0) {
        throw new Error("A name is required.");
    }
    return trimmed;
}
function normalizeProjectPath(input) {
    return stripTrailingSeparators(path.normalize(input.trim()));
}
/**
 * Comparison key for a project path. Paths are stored with the casing the user
 * picked, but compared case-insensitively where the file system is, so the same
 * folder cannot be saved twice under different casing.
 */
function getProjectPathKey(projectPath) {
    const normalized = normalizeProjectPath(projectPath);
    return isCaseInsensitiveFileSystem() ? normalized.toLowerCase() : normalized;
}
function isCaseInsensitiveFileSystem() {
    return process.platform === "win32" || process.platform === "darwin";
}
function stripTrailingSeparators(normalized) {
    let end = normalized.length;
    while (end > 1 && normalized.charAt(end - 1) === path.sep) {
        end -= 1;
    }
    const trimmed = normalized.slice(0, end);
    // "C:\", "/" and "\\" are roots rather than folders named "C:" or "", so they
    // keep their separator; everything else drops it.
    if (trimmed.length === 0 || trimmed === path.sep || /^[A-Za-z]:$/.test(trimmed)) {
        return normalized;
    }
    return trimmed;
}
function hasRootChildren(data) {
    return data !== undefined && data.children.length > 0;
}
function isEmptyRootData(data) {
    return data !== undefined && data.children.length === 0;
}
function findGroup(nodes, groupId) {
    for (const node of nodes) {
        if (node.kind === "group") {
            if (node.id === groupId) {
                return node;
            }
            const nested = findGroup(node.children, groupId);
            if (nested) {
                return nested;
            }
        }
    }
    return undefined;
}
function findProjectByPath(nodes, projectPath) {
    return findProjectByPathKey(nodes, getProjectPathKey(projectPath));
}
function findProjectByPathKey(nodes, projectPathKey) {
    for (const node of nodes) {
        if (node.kind === "project") {
            if (getProjectPathKey(node.projectPath) === projectPathKey) {
                return node;
            }
        }
        else {
            const nested = findProjectByPathKey(node.children, projectPathKey);
            if (nested) {
                return nested;
            }
        }
    }
    return undefined;
}
function findProjectById(nodes, projectId) {
    for (const node of nodes) {
        if (node.kind === "project") {
            if (node.id === projectId) {
                return node;
            }
        }
        else {
            const nested = findProjectById(node.children, projectId);
            if (nested) {
                return nested;
            }
        }
    }
    return undefined;
}
function removeNodeRecursive(nodes, nodeId) {
    const index = nodes.findIndex((node) => node.id === nodeId);
    if (index >= 0) {
        nodes.splice(index, 1);
        return true;
    }
    for (const node of nodes) {
        if (node.kind === "group" && removeNodeRecursive(node.children, nodeId)) {
            return true;
        }
    }
    return false;
}
function extractNode(nodes, nodeId) {
    const index = nodes.findIndex((node) => node.id === nodeId);
    if (index >= 0) {
        const [node] = nodes.splice(index, 1);
        return { node };
    }
    for (const node of nodes) {
        if (node.kind === "group") {
            const extracted = extractNode(node.children, nodeId);
            if (extracted) {
                return extracted;
            }
        }
    }
    return undefined;
}
function containsGroup(group, groupId) {
    if (group.id === groupId) {
        return true;
    }
    for (const child of group.children) {
        if (child.kind === "group" && containsGroup(child, groupId)) {
            return true;
        }
    }
    return false;
}
/**
 * Every saved project must have a unique path, so a clone that would collide
 * with an existing project (or with another project inside the clone) is
 * rejected before it reaches the tree.
 */
function assertClonedProjectPathsAreAvailable(nodes, cloned) {
    const clonedKeys = new Set();
    for (const clonedPath of collectProjectPathsFromGroup(cloned)) {
        const key = getProjectPathKey(clonedPath);
        const existing = findProjectByPathKey(nodes, key);
        if (existing) {
            throw new Error(`Cloning would reuse "${clonedPath}", which is already saved as "${existing.name}".`);
        }
        if (clonedKeys.has(key)) {
            throw new Error(`Cloning would save "${clonedPath}" more than once.`);
        }
        clonedKeys.add(key);
    }
}
function collectProjectPathsFromGroup(group) {
    const result = [];
    for (const child of group.children) {
        if (child.kind === "project") {
            result.push(child.projectPath);
        }
        else {
            result.push(...collectProjectPathsFromGroup(child));
        }
    }
    return result;
}
/**
 * Deepest folder that contains every path. It is always a parent of all of them,
 * never one of the paths itself, so the result does not depend on their order.
 * Returns "" when there is no such folder.
 */
function findCommonBasePath(paths) {
    if (paths.length === 0) {
        return "";
    }
    const normalized = paths.map((p) => normalizeProjectPath(p));
    // "C:\\", "\\\\server\\share\\" or "/": drives and shares are never split or crossed.
    const root = path.parse(normalized[0]).root;
    if (normalized.some((p) => !matchesPathSegment(path.parse(p).root, root))) {
        return "";
    }
    const segments = normalized.map((p) => splitPathSegments(p.slice(root.length)));
    const first = segments[0];
    let commonLength = Math.max(0, Math.min(...segments.map((segs) => segs.length)) - 1);
    for (const segs of segments.slice(1)) {
        let i = 0;
        while (i < commonLength && matchesPathSegment(first[i], segs[i])) {
            i++;
        }
        commonLength = i;
    }
    // Sharing only "/" means sharing nothing meaningful, unlike sharing a drive.
    if (commonLength === 0 && root === path.sep) {
        return "";
    }
    return root + first.slice(0, commonLength).join(path.sep);
}
/**
 * Folders a new base can stand in for: the deepest common folder of the paths,
 * then each of its parents. Replacing a parent keeps the common part below it,
 * e.g. replacing "repo" instead of "repo/packages" preserves "packages".
 */
function getRebaseCandidates(paths) {
    const candidates = [];
    let current = findCommonBasePath(paths);
    // As in findCommonBasePath, a bare "/" is not a meaningful base.
    while (current && current !== path.sep) {
        candidates.push(current);
        const parent = path.dirname(current);
        if (parent === current) {
            break;
        }
        current = parent;
    }
    return candidates;
}
/** Like `getRebaseCandidates`, but explains why when there are none. */
function requireRebaseCandidates(paths) {
    if (paths.length === 0) {
        throw new Error("Group has no projects to repath.");
    }
    const candidates = getRebaseCandidates(paths);
    if (candidates.length === 0) {
        throw new Error("The projects in this group do not share a common parent folder, so their paths cannot be rebased.");
    }
    return candidates;
}
function splitPathSegments(value) {
    return value.split(path.sep).filter((segment) => segment.length > 0);
}
function matchesPathSegment(left, right) {
    return isCaseInsensitiveFileSystem() ? left.toLowerCase() === right.toLowerCase() : left === right;
}
/**
 * Moves a path from `oldBase` to `newBase`. `oldBase` must come from
 * `getRebaseCandidates`: the path is known to be inside it, possibly with a
 * different casing, so its leading segments are dropped by count, not compared.
 */
function rebasePath(projectPath, oldBase, newBase) {
    const relativeSegments = splitPathSegments(normalizeProjectPath(projectPath)).slice(splitPathSegments(oldBase).length);
    return normalizeProjectPath(path.join(newBase, ...relativeSegments));
}
function deepCloneGroupWithRebase(group, oldBase, newBase, newName) {
    return {
        kind: "group",
        id: crypto.randomUUID(),
        name: newName,
        personalization: cloneNodePersonalization(group.personalization),
        children: group.children.map((child) => {
            if (child.kind === "group") {
                return deepCloneGroupWithRebase(child, oldBase, newBase, child.name);
            }
            else {
                return {
                    kind: "project",
                    id: crypto.randomUUID(),
                    name: child.name,
                    projectPath: rebasePath(child.projectPath, oldBase, newBase),
                    scripts: child.scripts?.map(cloneProjectScript),
                    personalization: cloneNodePersonalization(child.personalization)
                };
            }
        })
    };
}
function cloneProjectScript(script) {
    return script.kind === "package"
        ? {
            kind: "package",
            id: crypto.randomUUID(),
            scriptName: script.scriptName
        }
        : {
            kind: "custom",
            id: crypto.randomUUID(),
            name: script.name,
            command: script.command
        };
}
function findParentGroupIdForNode(nodes, targetId, currentParentId = undefined) {
    for (const node of nodes) {
        if (node.id === targetId) {
            return { found: true, parentId: currentParentId };
        }
        if (node.kind === "group") {
            const result = findParentGroupIdForNode(node.children, targetId, node.id);
            if (result.found) {
                return result;
            }
        }
    }
    return { found: false };
}
function normalizeRootData(value) {
    const record = asRecord(value, "The selected file does not contain a valid Shelfy configuration.");
    if (record.version !== 2) {
        throw new Error(`Unsupported configuration version "${String(record.version)}".`);
    }
    if (!Array.isArray(record.children)) {
        throw new Error("The selected configuration is missing its project tree.");
    }
    const usedIds = new Set();
    const projectPaths = new Set();
    return {
        version: 2,
        children: normalizeNodes(record.children, usedIds, projectPaths, "root")
    };
}
function normalizeNodes(value, usedIds, projectPaths, location) {
    if (!Array.isArray(value)) {
        throw new Error(`Expected an array of items at ${location}.`);
    }
    return value.map((node, index) => normalizeNode(node, usedIds, projectPaths, `${location}[${index}]`));
}
function normalizeNode(value, usedIds, projectPaths, location) {
    const record = asRecord(value, `Invalid item at ${location}.`);
    if (record.kind === "group") {
        return {
            kind: "group",
            id: getUniqueId(record.id, usedIds),
            name: readNonEmptyString(record.name, `Group name at ${location}`),
            children: normalizeNodes(record.children ?? [], usedIds, projectPaths, `${location}.children`),
            personalization: normalizeOptionalNodePersonalization(record.personalization, `${location}.personalization`)
        };
    }
    if (record.kind === "project") {
        const projectPath = normalizeProjectPath(readNonEmptyString(record.projectPath, `Project path at ${location}`));
        const projectPathKey = getProjectPathKey(projectPath);
        if (projectPaths.has(projectPathKey)) {
            throw new Error(`Duplicate project path in import file: "${projectPath}".`);
        }
        projectPaths.add(projectPathKey);
        return {
            kind: "project",
            id: getUniqueId(record.id, usedIds),
            name: readNonEmptyString(record.name, `Project name at ${location}`),
            projectPath,
            scripts: normalizeProjectScripts(record.scripts ?? [], usedIds, `${location}.scripts`),
            personalization: normalizeOptionalNodePersonalization(record.personalization, `${location}.personalization`)
        };
    }
    throw new Error(`Unsupported item kind at ${location}.`);
}
function normalizeProjectScripts(value, usedIds, location) {
    if (!Array.isArray(value)) {
        throw new Error(`Expected an array of scripts at ${location}.`);
    }
    const seenScripts = new Set();
    const scripts = [];
    for (let index = 0; index < value.length; index += 1) {
        const script = normalizeProjectScript(value[index], usedIds, `${location}[${index}]`);
        const scriptKey = script.kind === "package" ? `package:${script.scriptName}` : `custom:${script.command}`;
        if (seenScripts.has(scriptKey)) {
            throw new Error(`Duplicate script entry at ${location}: "${scriptKey}".`);
        }
        seenScripts.add(scriptKey);
        scripts.push(script);
    }
    return scripts;
}
function normalizeProjectScript(value, usedIds, location) {
    const record = asRecord(value, `Invalid script at ${location}.`);
    if (record.kind === "package") {
        return {
            kind: "package",
            id: getUniqueId(record.id, usedIds),
            scriptName: readNonEmptyString(record.scriptName, `Package script name at ${location}`)
        };
    }
    if (record.kind === "custom") {
        return {
            kind: "custom",
            id: getUniqueId(record.id, usedIds),
            name: readNonEmptyString(record.name, `Custom script name at ${location}`),
            command: readNonEmptyString(record.command, `Custom script command at ${location}`)
        };
    }
    throw new Error(`Unsupported script kind at ${location}.`);
}
function normalizeOptionalNodePersonalization(value, location) {
    if (value === undefined) {
        return undefined;
    }
    const record = asRecord(value, `Invalid personalization at ${location}.`);
    const color = readOptionalColor(record.color, `${location}.color`);
    const icon = readOptionalFontAwesomeIcon(record.icon, `${location}.icon`);
    return (0, personalization_1.normalizeNodePersonalization)({ color, icon });
}
function readOptionalColor(value, label) {
    if (value === undefined) {
        return undefined;
    }
    const color = readNonEmptyString(value, label);
    if (!(0, projectColor_1.isColorValue)(color)) {
        throw new Error(`${label} must be a valid color value.`);
    }
    return color;
}
function readOptionalFontAwesomeIcon(value, label) {
    if (value === undefined) {
        return undefined;
    }
    const iconName = readNonEmptyString(value, label);
    if (!(0, personalization_1.isKnownFontAwesomeIcon)(iconName)) {
        throw new Error(`${label} must be a valid Font Awesome Free Solid icon name.`);
    }
    return iconName;
}
function asRecord(value, message) {
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
        throw new Error(message);
    }
    return value;
}
function readNonEmptyString(value, label) {
    if (typeof value !== "string") {
        throw new Error(`${label} must be a non-empty string.`);
    }
    const normalized = value.trim();
    if (normalized.length === 0) {
        throw new Error(`${label} must be a non-empty string.`);
    }
    return normalized;
}
function getUniqueId(value, usedIds) {
    const preferred = typeof value === "string" && value.trim().length > 0 ? value.trim() : undefined;
    if (preferred && !usedIds.has(preferred)) {
        usedIds.add(preferred);
        return preferred;
    }
    let generated = crypto.randomUUID();
    while (usedIds.has(generated)) {
        generated = crypto.randomUUID();
    }
    usedIds.add(generated);
    return generated;
}
function findNodeById(nodes, nodeId) {
    for (const node of nodes) {
        if (node.id === nodeId) {
            return node;
        }
        if (node.kind === "group") {
            const nested = findNodeById(node.children, nodeId);
            if (nested) {
                return nested;
            }
        }
    }
    return undefined;
}
function cloneNodePersonalization(personalization) {
    return (0, personalization_1.normalizeNodePersonalization)(personalization);
}
//# sourceMappingURL=store.js.map