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
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const fs = __importStar(require("node:fs"));
const os = __importStar(require("node:os"));
const path = __importStar(require("node:path"));
const node_test_1 = __importDefault(require("node:test"));
const groupWorkspace_1 = require("../groupWorkspace");
const htmlTemplate_1 = require("../htmlTemplate");
const projectManagerImport_1 = require("../projectManagerImport");
const projectScriptState_1 = require("../projectScriptState");
const store_1 = require("../store");
const treeFilter_1 = require("../treeFilter");
const treeBehavior_1 = require("../treeBehavior");
const STORAGE_KEY = "shelfy.data.v2";
const LEGACY_STORAGE_KEY = "globalProjects.data.v2";
function readManifest() {
    const manifestPath = path.resolve(__dirname, "..", "..", "package.json");
    return JSON.parse(fs.readFileSync(manifestPath, "utf8"));
}
function createTree() {
    return [
        {
            kind: "group",
            id: "frontend",
            name: "Frontend",
            children: [
                {
                    kind: "project",
                    id: "web-app",
                    name: "Web App",
                    projectPath: "C:\\projects\\web-app"
                },
                {
                    kind: "group",
                    id: "components",
                    name: "Components",
                    children: [
                        {
                            kind: "group",
                            id: "buttons",
                            name: "Buttons",
                            children: []
                        }
                    ]
                }
            ]
        },
        {
            kind: "group",
            id: "backend",
            name: "Backend",
            children: []
        },
        {
            kind: "project",
            id: "root-tool",
            name: "Root Tool",
            projectPath: "C:\\projects\\root-tool"
        }
    ];
}
function createProjectWithScripts() {
    return {
        kind: "project",
        id: "project-a",
        name: "Project A",
        projectPath: "C:\\projects\\project-a",
        scripts: [
            {
                kind: "custom",
                id: "custom-dev",
                name: "Dev Server",
                command: "npm run dev"
            },
            {
                kind: "package",
                id: "package-test",
                scriptName: "test"
            }
        ]
    };
}
function createStoreContext(initialState) {
    const state = new Map();
    for (const [key, value] of Object.entries(initialState)) {
        if (value !== undefined) {
            state.set(key, value);
        }
    }
    return {
        globalState: {
            get(key) {
                return state.get(key);
            },
            update(key, value) {
                if (value === undefined) {
                    state.delete(key);
                }
                else {
                    state.set(key, value);
                }
                return Promise.resolve();
            }
        }
    };
}
/** Runs `run` with a settable storage mode and a temporary global storage folder. */
async function withStorageModes(run) {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { workspace } = require("vscode");
    const originalGetConfiguration = workspace.getConfiguration;
    const globalDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "shelfy-test-"));
    let mode = "profile";
    workspace.getConfiguration = () => ({
        get: () => mode,
        inspect: () => ({ globalValue: mode })
    });
    try {
        await run((nextMode) => {
            mode = nextMode;
        }, globalDirectory);
    }
    finally {
        workspace.getConfiguration = originalGetConfiguration;
        fs.rmSync(globalDirectory, { recursive: true, force: true });
    }
}
function createProfileStore(globalDirectory) {
    return new store_1.ProjectStore({
        ...createStoreContext({}),
        globalStorageUri: { fsPath: globalDirectory }
    });
}
(0, node_test_1.default)("drag and drop mime types are disabled outside edit mode", () => {
    strict_1.default.deepEqual((0, treeBehavior_1.getShelfyTreeMimeTypes)(false), []);
});
(0, node_test_1.default)("drag and drop mime types are enabled in edit mode", () => {
    strict_1.default.deepEqual((0, treeBehavior_1.getShelfyTreeMimeTypes)(true), [treeBehavior_1.SHELFY_TREE_MIME]);
});
(0, node_test_1.default)("project rows do not expose an open command in edit mode", () => {
    strict_1.default.equal((0, treeBehavior_1.getProjectRowCommandDefinition)(true), undefined);
    strict_1.default.deepEqual((0, treeBehavior_1.getProjectRowCommandDefinition)(false), {
        command: "shelfy.openProjectFromRow",
        title: "Open Project"
    });
});
(0, node_test_1.default)("filter mode disables tree editing affordances", () => {
    strict_1.default.equal((0, treeBehavior_1.isShelfyTreeEditable)(true, false), true);
    strict_1.default.equal((0, treeBehavior_1.isShelfyTreeEditable)(true, true), false);
    strict_1.default.deepEqual((0, treeBehavior_1.getShelfyTreeMimeTypes)((0, treeBehavior_1.isShelfyTreeEditable)(true, true)), []);
    strict_1.default.deepEqual((0, treeBehavior_1.getProjectRowCommandDefinition)((0, treeBehavior_1.isShelfyTreeEditable)(true, true)), {
        command: "shelfy.openProjectFromRow",
        title: "Open Project"
    });
});
(0, node_test_1.default)("manifest hides project open actions in edit mode", () => {
    const manifest = readManifest();
    const menuItems = manifest.contributes.menus["view/item/context"];
    const commandsToCheck = [
        "shelfy.openProject",
        "shelfy.openProjectInNewWindow",
        "shelfy.openInExplorer"
    ];
    for (const command of commandsToCheck) {
        const menuItem = menuItems.find((item) => item.command === command);
        const commandContribution = manifest.contributes.commands.find((item) => item.command === command);
        strict_1.default.ok(menuItem, `Expected to find menu contribution for ${command}`);
        strict_1.default.ok(commandContribution, `Expected to find command contribution for ${command}`);
        strict_1.default.match(menuItem.when ?? "", /!shelfy\.editMode/);
        strict_1.default.match(commandContribution.enablement ?? "", /missingPath/);
    }
});
(0, node_test_1.default)("project move destinations include folders other than its current parent", () => {
    const destinations = (0, treeBehavior_1.getMoveDestinations)(createTree(), "root-tool");
    strict_1.default.deepEqual(destinations.map((destination) => destination.targetGroupId), ["frontend", "components", "buttons", "backend"]);
    strict_1.default.equal(destinations.some((destination) => destination.targetGroupId === undefined), false);
});
(0, node_test_1.default)("project inside a folder can move to root", () => {
    const destinations = (0, treeBehavior_1.getMoveDestinations)(createTree(), "web-app");
    strict_1.default.ok(destinations.some((destination) => destination.targetGroupId === undefined));
    strict_1.default.equal(destinations.some((destination) => destination.targetGroupId === "frontend"), false);
});
(0, node_test_1.default)("folder cannot move into itself or descendants", () => {
    const destinations = (0, treeBehavior_1.getMoveDestinations)(createTree(), "frontend");
    strict_1.default.deepEqual(destinations.map((destination) => destination.targetGroupId), ["backend"]);
});
(0, node_test_1.default)("root and current parent no-op move destinations are excluded", () => {
    const rootProjectDestinations = (0, treeBehavior_1.getMoveDestinations)(createTree(), "root-tool");
    const nestedProjectDestinations = (0, treeBehavior_1.getMoveDestinations)(createTree(), "web-app");
    strict_1.default.equal(rootProjectDestinations.some((destination) => destination.targetGroupId === undefined), false);
    strict_1.default.equal(nestedProjectDestinations.some((destination) => destination.targetGroupId === "frontend"), false);
});
(0, node_test_1.default)("adjacent move targets stay within the current level", () => {
    strict_1.default.deepEqual((0, treeBehavior_1.getAdjacentMoveTargets)(createTree(), "frontend"), {
        up: undefined,
        down: {
            parentGroupId: undefined,
            targetIndex: 1
        }
    });
    strict_1.default.deepEqual((0, treeBehavior_1.getAdjacentMoveTargets)(createTree(), "web-app"), {
        up: undefined,
        down: {
            parentGroupId: "frontend",
            targetIndex: 1
        }
    });
    strict_1.default.deepEqual((0, treeBehavior_1.getAdjacentMoveTargets)(createTree(), "components"), {
        up: {
            parentGroupId: "frontend",
            targetIndex: 0
        },
        down: undefined
    });
    strict_1.default.deepEqual((0, treeBehavior_1.getAdjacentMoveTargets)(createTree(), "buttons"), {
        up: undefined,
        down: undefined
    });
});
(0, node_test_1.default)("adjacent script move targets stay within the current command level", () => {
    const project = createProjectWithScripts();
    strict_1.default.deepEqual((0, treeBehavior_1.getAdjacentScriptMoveTargets)(project.scripts, "custom-dev"), {
        up: undefined,
        down: {
            parentGroupId: undefined,
            targetIndex: 1
        }
    });
    strict_1.default.deepEqual((0, treeBehavior_1.getAdjacentScriptMoveTargets)(project.scripts, "package-test"), {
        up: {
            parentGroupId: undefined,
            targetIndex: 0
        },
        down: undefined
    });
});
(0, node_test_1.default)("manifest contributes move up and move down actions while reordering is possible", () => {
    const manifest = readManifest();
    const commands = manifest.contributes.commands;
    const menuItems = manifest.contributes.menus["view/item/context"];
    const moveUpCommand = commands.find((command) => command.command === "shelfy.moveItemUp");
    const moveDownCommand = commands.find((command) => command.command === "shelfy.moveItemDown");
    const moveUpMenuItem = menuItems.find((item) => item.command === "shelfy.moveItemUp");
    const moveDownMenuItem = menuItems.find((item) => item.command === "shelfy.moveItemDown");
    strict_1.default.ok(moveUpCommand, "Expected command contribution for shelfy.moveItemUp");
    strict_1.default.ok(moveDownCommand, "Expected command contribution for shelfy.moveItemDown");
    strict_1.default.ok(moveUpMenuItem, "Expected to find menu contribution for shelfy.moveItemUp");
    strict_1.default.ok(moveDownMenuItem, "Expected to find menu contribution for shelfy.moveItemDown");
    strict_1.default.match(moveUpCommand.enablement ?? "", /canMoveUp/);
    strict_1.default.match(moveDownCommand.enablement ?? "", /canMoveDown/);
    strict_1.default.doesNotMatch(moveUpMenuItem.when ?? "", /canMoveUp/);
    strict_1.default.doesNotMatch(moveDownMenuItem.when ?? "", /canMoveDown/);
    // Reordering is gated on `canReorder`, which is stricter than edit mode: a
    // sorted view renders a different order than the one being written.
    strict_1.default.match(moveUpMenuItem.when ?? "", /shelfy\.canReorder/);
    strict_1.default.match(moveDownMenuItem.when ?? "", /shelfy\.canReorder/);
    // Scripts are never sorted, so for them edit mode is enough.
    const scriptsInEditMode = /viewItem =~ \/\^script\(\?:\$\|:\)\/ && shelfy\.editMode/;
    const scriptMoveItems = menuItems.filter((item) => item.command === "shelfy.moveItemUp" || item.command === "shelfy.moveItemDown");
    strict_1.default.equal(scriptMoveItems.length, 4);
    for (const item of scriptMoveItems) {
        strict_1.default.match(item.when ?? "", scriptsInEditMode);
    }
    strict_1.default.match(moveUpCommand.enablement ?? "", /shelfy\.canReorder/);
    strict_1.default.match(moveDownCommand.enablement ?? "", /shelfy\.canReorder/);
    // Moving into a folder appends to that folder, so it stays available in a
    // sorted view.
    const moveToFolderMenuItem = menuItems.find((item) => item.command === "shelfy.moveItemToFolder");
    strict_1.default.ok(moveToFolderMenuItem, "Expected menu contribution for shelfy.moveItemToFolder");
    strict_1.default.match(moveToFolderMenuItem.when ?? "", /shelfy\.editMode/);
});
(0, node_test_1.default)("manifest contributes personalization actions for projects and folders in edit mode", () => {
    const manifest = readManifest();
    const commands = manifest.contributes.commands;
    const menuItems = manifest.contributes.menus["view/item/context"];
    const editMenuItem = menuItems.find((item) => item.command === "shelfy.editItemPersonalization");
    const revertMenuItem = menuItems.find((item) => item.command === "shelfy.revertItemPersonalization");
    strict_1.default.ok(commands.some((command) => command.command === "shelfy.editItemPersonalization"));
    strict_1.default.ok(commands.some((command) => command.command === "shelfy.revertItemPersonalization"));
    strict_1.default.ok(editMenuItem, "Expected to find menu contribution for shelfy.editItemPersonalization");
    strict_1.default.ok(revertMenuItem, "Expected to find menu contribution for shelfy.revertItemPersonalization");
    strict_1.default.match(editMenuItem.when ?? "", /shelfy\.editMode/);
    strict_1.default.match(editMenuItem.when ?? "", /viewItem =~ \/\^group/);
    strict_1.default.match(editMenuItem.when ?? "", /viewItem =~ \/\^project/);
    strict_1.default.match(revertMenuItem.when ?? "", /hasPersonalization/);
});
(0, node_test_1.default)("manifest contributes change project folder action for projects in edit mode", () => {
    const manifest = readManifest();
    const command = manifest.contributes.commands.find((candidate) => candidate.command === "shelfy.changeProjectPath");
    const menuItem = manifest.contributes.menus["view/item/context"].find((candidate) => candidate.command === "shelfy.changeProjectPath");
    strict_1.default.ok(command, "Expected command contribution for shelfy.changeProjectPath");
    strict_1.default.ok(menuItem, "Expected menu contribution for shelfy.changeProjectPath");
    strict_1.default.equal(command.icon, "$(folder-opened)");
    strict_1.default.match(menuItem.when ?? "", /shelfy\.editMode/);
    strict_1.default.match(menuItem.when ?? "", /\^project/);
});
(0, node_test_1.default)("store reorders projects and folders within their current level", async () => {
    const store = new store_1.ProjectStore(createStoreContext({
        [STORAGE_KEY]: {
            version: 2,
            children: createTree()
        }
    }));
    await store.initialize();
    await store.moveNode("web-app", "frontend", 1);
    await store.moveNode("backend", undefined, 0);
    const data = store.read();
    strict_1.default.deepEqual(data.children.map((node) => node.id), ["backend", "frontend", "root-tool"]);
    const frontend = data.children[1];
    strict_1.default.equal(frontend?.kind, "group");
    if (!frontend || frontend.kind !== "group") {
        throw new Error("Expected frontend group.");
    }
    strict_1.default.deepEqual(frontend.children.map((node) => node.id), ["components", "web-app"]);
});
(0, node_test_1.default)("store reorders scripts within their project command level", async () => {
    const store = new store_1.ProjectStore(createStoreContext({
        [STORAGE_KEY]: {
            version: 2,
            children: [createProjectWithScripts()]
        }
    }));
    await store.initialize();
    await store.moveProjectScript("project-a", "custom-dev", 1);
    let project = store.read().children[0];
    strict_1.default.equal(project?.kind, "project");
    if (!project || project.kind !== "project") {
        throw new Error("Expected project with scripts.");
    }
    strict_1.default.deepEqual(project.scripts?.map((script) => script.id), ["package-test", "custom-dev"]);
    await store.moveProjectScript("project-a", "custom-dev", 0);
    project = store.read().children[0];
    strict_1.default.equal(project?.kind, "project");
    if (!project || project.kind !== "project") {
        throw new Error("Expected project with scripts.");
    }
    strict_1.default.deepEqual(project.scripts?.map((script) => script.id), ["custom-dev", "package-test"]);
});
(0, node_test_1.default)("store updates project paths and keeps duplicate path protection", async () => {
    const store = new store_1.ProjectStore(createStoreContext({
        [STORAGE_KEY]: {
            version: 2,
            children: createTree()
        }
    }));
    await store.initialize();
    await store.updateProjectPath("root-tool", "C:\\projects\\root-tool-renamed");
    const data = store.read();
    const rootTool = data.children.find((node) => node.id === "root-tool");
    strict_1.default.equal(rootTool?.kind, "project");
    if (!rootTool || rootTool.kind !== "project") {
        throw new Error("Expected root project.");
    }
    strict_1.default.equal(rootTool.projectPath, "C:\\projects\\root-tool-renamed");
    await strict_1.default.rejects(() => store.updateProjectPath("root-tool", "C:\\projects\\web-app"), /already saved/);
});
(0, node_test_1.default)("store saves and clears personalization for folders and projects", async () => {
    const store = new store_1.ProjectStore(createStoreContext({
        [STORAGE_KEY]: {
            version: 2,
            children: createTree()
        }
    }));
    await store.initialize();
    await store.setNodePersonalization("frontend", {
        color: "#123456",
        icon: "folder"
    });
    await store.setNodePersonalization("root-tool", {
        color: "rgb(12, 34, 56)",
        icon: "star"
    });
    let data = store.read();
    const frontend = data.children.find((node) => node.id === "frontend");
    const rootTool = data.children.find((node) => node.id === "root-tool");
    strict_1.default.equal(frontend?.kind, "group");
    strict_1.default.equal(rootTool?.kind, "project");
    if (!frontend || frontend.kind !== "group" || !rootTool || rootTool.kind !== "project") {
        throw new Error("Expected test nodes to exist.");
    }
    strict_1.default.deepEqual(frontend.personalization, {
        color: "#123456",
        icon: "folder"
    });
    strict_1.default.deepEqual(rootTool.personalization, {
        color: "rgb(12, 34, 56)",
        icon: "star"
    });
    await store.setNodePersonalization("frontend", undefined);
    data = store.read();
    const updatedFrontend = data.children.find((node) => node.id === "frontend");
    strict_1.default.equal(updatedFrontend?.kind, "group");
    if (!updatedFrontend || updatedFrontend.kind !== "group") {
        throw new Error("Expected frontend group to exist.");
    }
    strict_1.default.equal(updatedFrontend.personalization, undefined);
});
(0, node_test_1.default)("editing a custom script preserves its identifier and updates its values", () => {
    const project = createProjectWithScripts();
    const updated = (0, projectScriptState_1.updateProjectScriptInProject)(project, "custom-dev", {
        kind: "custom",
        name: "API Dev",
        command: "pnpm dev"
    });
    strict_1.default.deepEqual(updated, {
        kind: "custom",
        id: "custom-dev",
        name: "API Dev",
        command: "pnpm dev"
    });
    strict_1.default.deepEqual(project.scripts?.[0], updated);
});
(0, node_test_1.default)("editing a script rejects a duplicate package script already on the project", () => {
    const project = createProjectWithScripts();
    (0, projectScriptState_1.addProjectScriptsToProject)(project, [{ kind: "package", scriptName: "build" }]);
    strict_1.default.throws(() => (0, projectScriptState_1.updateProjectScriptInProject)(project, "package-test", {
        kind: "package",
        scriptName: "build"
    }), /already configured/);
});
(0, node_test_1.default)("tree filter keeps ancestors of matching projects and matches project paths", () => {
    const filtered = (0, treeFilter_1.filterTreeNodes)(createTree(), "root-tool");
    strict_1.default.deepEqual(filtered, [
        {
            kind: "project",
            id: "root-tool",
            name: "Root Tool",
            projectPath: "C:\\projects\\root-tool"
        }
    ]);
    const pathFiltered = (0, treeFilter_1.filterTreeNodes)(createTree(), "projects\\web-app");
    strict_1.default.equal(pathFiltered.length, 1);
    strict_1.default.equal(pathFiltered[0]?.kind, "group");
    strict_1.default.equal(pathFiltered[0]?.id, "frontend");
});
(0, node_test_1.default)("tree filter keeps a full matching group subtree", () => {
    const filtered = (0, treeFilter_1.filterTreeNodes)(createTree(), "frontend");
    strict_1.default.deepEqual(filtered, [createTree()[0]]);
});
(0, node_test_1.default)("tree filter matches scripts on a project", () => {
    const nodes = [createProjectWithScripts()];
    const filteredByName = (0, treeFilter_1.filterTreeNodes)(nodes, "dev server");
    const filteredByCommand = (0, treeFilter_1.filterTreeNodes)(nodes, "pnpm dev");
    strict_1.default.equal(filteredByName.length, 1);
    strict_1.default.equal(filteredByCommand.length, 0);
    const updatedProject = createProjectWithScripts();
    (0, projectScriptState_1.updateProjectScriptInProject)(updatedProject, "custom-dev", {
        kind: "custom",
        name: "API Dev",
        command: "pnpm dev"
    });
    strict_1.default.equal((0, treeFilter_1.filterTreeNodes)([updatedProject], "pnpm dev").length, 1);
});
(0, node_test_1.default)("tree filter normalization trims and lowercases input", () => {
    strict_1.default.equal((0, treeFilter_1.normalizeTreeFilterText)("  FrontEnd  "), "frontend");
    strict_1.default.equal((0, treeFilter_1.normalizeTreeFilterText)("   "), undefined);
});
(0, node_test_1.default)("manifest contributes edit script action only for script items in edit mode", () => {
    const manifest = readManifest();
    const menuItems = manifest.contributes.menus["view/item/context"];
    const menuItem = menuItems.find((item) => item.command === "shelfy.editProjectScript");
    strict_1.default.ok(manifest.contributes.commands.some((command) => command.command === "shelfy.editProjectScript"));
    strict_1.default.ok(menuItem, "Expected to find menu contribution for shelfy.editProjectScript");
    strict_1.default.match(menuItem.when ?? "", /shelfy\.editMode/);
    strict_1.default.match(menuItem.when ?? "", /\^script/);
    strict_1.default.doesNotMatch(menuItem.when ?? "", /!shelfy\.editMode/);
});
(0, node_test_1.default)("manifest contributes filter actions in the view title", () => {
    const manifest = readManifest();
    const titleMenuItems = manifest.contributes.menus["view/title"];
    const setFilterMenuItem = titleMenuItems.find((item) => item.command === "shelfy.setFilter");
    const clearFilterMenuItem = titleMenuItems.find((item) => item.command === "shelfy.clearFilter");
    const sortMenuItem = titleMenuItems.find((item) => item.command === "shelfy.cycleSortFromNone");
    strict_1.default.ok(manifest.contributes.commands.some((command) => command.command === "shelfy.setFilter"));
    strict_1.default.ok(manifest.contributes.commands.some((command) => command.command === "shelfy.clearFilter"));
    strict_1.default.ok(manifest.contributes.commands.some((command) => command.command === "shelfy.cycleSortFromNone"));
    strict_1.default.ok(setFilterMenuItem, "Expected to find menu contribution for shelfy.setFilter");
    strict_1.default.ok(clearFilterMenuItem, "Expected to find menu contribution for shelfy.clearFilter");
    strict_1.default.ok(sortMenuItem, "Expected to find menu contribution for shelfy.cycleSortFromNone");
    strict_1.default.match(setFilterMenuItem.when ?? "", /view == shelfyView/);
    strict_1.default.match(clearFilterMenuItem.when ?? "", /shelfy\.hasFilter/);
    strict_1.default.match(sortMenuItem.when ?? "", /shelfy\.sortMode == none/);
    strict_1.default.equal(setFilterMenuItem.group, "navigation@1");
    strict_1.default.equal(clearFilterMenuItem.group, "navigation@2");
    strict_1.default.equal(sortMenuItem.group, "navigation@3");
});
(0, node_test_1.default)("manifest orders collapse and edit actions in the view title", () => {
    const manifest = readManifest();
    const titleMenuItems = manifest.contributes.menus["view/title"];
    const collapseMenuItem = titleMenuItems.find((item) => item.command === "shelfy.collapseAll");
    const enableEditMenuItem = titleMenuItems.find((item) => item.command === "shelfy.enableEditMode");
    const disableEditMenuItem = titleMenuItems.find((item) => item.command === "shelfy.disableEditMode");
    const addFolderMenuItem = titleMenuItems.find((item) => item.command === "shelfy.addRootGroup");
    const addProjectMenuItem = titleMenuItems.find((item) => item.command === "shelfy.addProject");
    const refreshMenuItem = titleMenuItems.find((item) => item.command === "shelfy.refresh");
    const settingsMenuItem = titleMenuItems.find((item) => item.command === "shelfy.openSettings");
    strict_1.default.equal(collapseMenuItem?.group, "navigation@4");
    strict_1.default.equal(collapseMenuItem?.order, 0);
    strict_1.default.equal(enableEditMenuItem?.group, "navigation@4");
    strict_1.default.equal(enableEditMenuItem?.order, 1);
    strict_1.default.equal(disableEditMenuItem?.group, "navigation@6");
    strict_1.default.equal(disableEditMenuItem?.order, 1);
    strict_1.default.equal(addFolderMenuItem?.group, "navigation@5");
    strict_1.default.equal(addProjectMenuItem?.group, "navigation@6");
    strict_1.default.equal(addProjectMenuItem?.order, 0);
    strict_1.default.equal(refreshMenuItem?.group, "navigation@7");
    strict_1.default.equal(settingsMenuItem?.group, "navigation@8");
});
(0, node_test_1.default)("manifest contributes a settings action last in the view title", () => {
    const manifest = readManifest();
    const titleMenuItems = manifest.contributes.menus["view/title"];
    const settingsMenuItem = titleMenuItems.find((item) => item.command === "shelfy.openSettings");
    const settingsCommand = manifest.contributes.commands.find((command) => command.command === "shelfy.openSettings");
    strict_1.default.ok(settingsCommand, "Expected to find command contribution for shelfy.openSettings");
    strict_1.default.equal(settingsCommand.icon, "$(settings-gear)");
    strict_1.default.ok(settingsMenuItem, "Expected to find menu contribution for shelfy.openSettings");
    strict_1.default.match(settingsMenuItem.when ?? "", /view == shelfyView/);
    strict_1.default.equal(settingsMenuItem.group, "navigation@8");
    for (const menuItem of titleMenuItems) {
        if (menuItem.command === "shelfy.openSettings") {
            continue;
        }
        const match = menuItem.group?.match(/@(\d+)$/);
        if (match) {
            strict_1.default.ok(Number(match[1]) < 8, `Expected ${menuItem.command} to appear before shelfy.openSettings`);
        }
    }
});
(0, node_test_1.default)("manifest hides edit mode toggle while a filter is active", () => {
    const titleMenuItems = readManifest().contributes.menus["view/title"];
    const enableEditModeMenuItem = titleMenuItems.find((item) => item.command === "shelfy.enableEditMode");
    strict_1.default.ok(enableEditModeMenuItem, "Expected to find menu contribution for shelfy.enableEditMode");
    strict_1.default.match(enableEditModeMenuItem.when ?? "", /!shelfy\.hasFilter/);
});
(0, node_test_1.default)("manifest contributes a clear filter lens icon", () => {
    const command = readManifest().contributes.commands.find((candidate) => candidate.command === "shelfy.clearFilter");
    strict_1.default.deepEqual(command?.icon, {
        light: "media/light/clear-filter.svg",
        dark: "media/dark/clear-filter.svg"
    });
});
(0, node_test_1.default)("manifest contributes shelfy settings and deprecates legacy aliases", () => {
    const properties = readManifest().contributes.configuration.properties;
    strict_1.default.ok(properties["shelfy.clickAction"]);
    strict_1.default.ok(properties["shelfy.showProjectPath"]);
    strict_1.default.ok(properties["shelfy.confirmOnClick"]);
    strict_1.default.strictEqual(properties["shelfy.confirmOnClick"].type, "boolean");
    strict_1.default.match(properties["globalProjects.clickAction"]?.deprecationMessage ?? "", /shelfy\.clickAction/);
    strict_1.default.match(properties["globalProjects.showProjectPath"]?.deprecationMessage ?? "", /shelfy\.showProjectPath/);
});
(0, node_test_1.default)("store falls back to legacy data when v2 storage only contains the empty root", async () => {
    const legacyData = {
        version: 2,
        children: [
            {
                kind: "project",
                id: "legacy-project",
                name: "Legacy Project",
                projectPath: "C:\\projects\\legacy-project"
            }
        ]
    };
    const store = new store_1.ProjectStore(createStoreContext({
        [STORAGE_KEY]: { version: 2, children: [] },
        [LEGACY_STORAGE_KEY]: legacyData
    }));
    await store.initialize();
    strict_1.default.deepEqual(store.read(), legacyData);
});
(0, node_test_1.default)("writing v2 data clears legacy storage so empty trees stay empty", async () => {
    const legacyData = {
        version: 2,
        children: [
            {
                kind: "project",
                id: "legacy-project",
                name: "Legacy Project",
                projectPath: "C:\\projects\\legacy-project"
            }
        ]
    };
    const store = new store_1.ProjectStore(createStoreContext({
        [STORAGE_KEY]: { version: 2, children: [] },
        [LEGACY_STORAGE_KEY]: legacyData
    }));
    await store.write({ version: 2, children: [] });
    strict_1.default.deepEqual(store.read(), { version: 2, children: [] });
});
const CASE_INSENSITIVE_FILE_SYSTEM = process.platform === "win32" || process.platform === "darwin";
/** Builds an absolute path that is meaningful on the host platform. */
function absoluteProjectPath(...segments) {
    return process.platform === "win32"
        ? path.join("C:\\", ...segments)
        : path.join("/", ...segments);
}
/** Two absolute paths that share no common parent folder on the host platform. */
function unrelatedProjectPaths() {
    return process.platform === "win32"
        ? ["C:\alpha\one", "D:\beta\two"]
        : ["/alpha/one", "/beta/two"];
}
function createStoreWithChildren(children) {
    return new store_1.ProjectStore(createStoreContext({
        [STORAGE_KEY]: { version: 2, children }
    }));
}
function collectProjectPaths(nodes, collected = []) {
    for (const node of nodes) {
        if (node.kind === "project") {
            collected.push(node.projectPath);
        }
        else {
            collectProjectPaths(node.children, collected);
        }
    }
    return collected;
}
(0, node_test_1.default)("a rejected move leaves the dragged item in the tree", async () => {
    const store = createStoreWithChildren(createTree());
    await store.initialize();
    // Dropping a group onto one of its own descendants has to be refused without
    // extracting the group from the live tree first.
    await strict_1.default.rejects(() => store.moveNode("frontend", "buttons", 0), /into itself or one of its children/);
    strict_1.default.deepEqual(store.read().children.map((node) => node.id), ["frontend", "backend", "root-tool"]);
    const frontend = store.read().children[0];
    if (!frontend || frontend.kind !== "group") {
        throw new Error("Expected frontend group.");
    }
    strict_1.default.deepEqual(frontend.children.map((node) => node.id), ["web-app", "components"]);
});
(0, node_test_1.default)("a move onto a missing group is refused without losing the dragged item", async () => {
    const store = createStoreWithChildren(createTree());
    await store.initialize();
    await strict_1.default.rejects(() => store.moveNode("root-tool", "does-not-exist", 0), /not found/);
    strict_1.default.deepEqual(store.read().children.map((node) => node.id), ["frontend", "backend", "root-tool"]);
});
(0, node_test_1.default)("project paths are stored without a trailing separator", async () => {
    const store = createStoreWithChildren([]);
    await store.initialize();
    const projectPath = absoluteProjectPath("projects", "web-app");
    const added = await store.addProject({ name: "Web App", projectPath: projectPath + path.sep });
    strict_1.default.equal(added.projectPath, projectPath);
});
(0, node_test_1.default)("the same folder cannot be saved twice under an equivalent path", async () => {
    const store = createStoreWithChildren([]);
    await store.initialize();
    const projectPath = absoluteProjectPath("projects", "web-app");
    await store.addProject({ name: "Web App", projectPath });
    const equivalentPaths = [
        projectPath + path.sep,
        path.join(projectPath, ".", ""),
        absoluteProjectPath("projects", "unused", "..", "web-app")
    ];
    for (const equivalentPath of equivalentPaths) {
        await strict_1.default.rejects(() => store.addProject({ name: "Duplicate", projectPath: equivalentPath }), /already saved/, `Expected "${equivalentPath}" to be rejected as a duplicate.`);
    }
    strict_1.default.equal(store.read().children.length, 1);
});
(0, node_test_1.default)("the same folder cannot be saved twice under different casing", { skip: CASE_INSENSITIVE_FILE_SYSTEM ? false : "file system is case-sensitive" }, async () => {
    const store = createStoreWithChildren([]);
    await store.initialize();
    const projectPath = absoluteProjectPath("Projects", "Web-App");
    await store.addProject({ name: "Web App", projectPath });
    await strict_1.default.rejects(() => store.addProject({ name: "Duplicate", projectPath: projectPath.toLowerCase() }), /already saved/);
    await strict_1.default.rejects(() => store.updateProjectPath("root-tool", projectPath.toLowerCase()), /not found|already saved/);
    // The casing the user picked is preserved for display.
    const stored = store.read().children[0];
    if (!stored || stored.kind !== "project") {
        throw new Error("Expected stored project.");
    }
    strict_1.default.equal(stored.projectPath, projectPath);
});
(0, node_test_1.default)("cloning a group rebases its project paths onto the new base", async () => {
    const store = createStoreWithChildren([
        {
            kind: "group",
            id: "repos",
            name: "Repos",
            children: [
                {
                    kind: "project",
                    id: "one",
                    name: "One",
                    projectPath: absoluteProjectPath("src", "one")
                },
                {
                    kind: "group",
                    id: "nested",
                    name: "Nested",
                    children: [
                        {
                            kind: "project",
                            id: "two",
                            name: "Two",
                            projectPath: absoluteProjectPath("src", "nested", "two")
                        }
                    ]
                }
            ]
        }
    ]);
    await store.initialize();
    const newBase = absoluteProjectPath("worktree");
    const { group, replacedBase } = await store.cloneGroupWithNewBase("repos", "Repos Copy", newBase);
    strict_1.default.equal(replacedBase, absoluteProjectPath("src"));
    strict_1.default.deepEqual(collectProjectPaths([group]), [
        path.join(newBase, "one"),
        path.join(newBase, "nested", "two")
    ]);
});
async function clonePaths(projectPaths, newBase, oldBase) {
    const store = createStoreWithChildren([
        {
            kind: "group",
            id: "repos",
            name: "Repos",
            children: projectPaths.map((projectPath, index) => ({
                kind: "project",
                id: `project-${index}`,
                name: `Project ${index}`,
                projectPath
            }))
        }
    ]);
    await store.initialize();
    const { group } = await store.cloneGroupWithNewBase("repos", "Repos Copy", newBase, oldBase);
    return collectProjectPaths([group]);
}
(0, node_test_1.default)("cloning a group rebases paths that differ only in casing", { skip: CASE_INSENSITIVE_FILE_SYSTEM ? false : "file system is case-sensitive" }, async () => {
    const newBase = absoluteProjectPath("worktree");
    strict_1.default.deepEqual(await clonePaths([absoluteProjectPath("Src", "one"), absoluteProjectPath("src", "Two")], newBase), [path.join(newBase, "one"), path.join(newBase, "Two")]);
});
(0, node_test_1.default)("cloning a group rebases Windows drives and network shares", { skip: process.platform === "win32" ? false : "Windows paths only" }, async () => {
    strict_1.default.deepEqual(await clonePaths(["C:\\src\\a", "c:\\src\\b"], "d:\\wt"), ["d:\\wt\\a", "d:\\wt\\b"]);
    strict_1.default.deepEqual(await clonePaths(["C:\\a", "C:\\b"], "C:\\wt"), ["C:\\wt\\a", "C:\\wt\\b"]);
    strict_1.default.deepEqual(await clonePaths(["C:\\src\\a", "C:\\src\\b"], "D:\\"), ["D:\\a", "D:\\b"]);
    strict_1.default.deepEqual(await clonePaths(["\\\\server\\share\\a", "\\\\server\\share\\b"], "C:\\wt"), ["C:\\wt\\a", "C:\\wt\\b"]);
    await strict_1.default.rejects(() => clonePaths(["\\\\server\\one\\a", "\\\\server\\two\\b"], "C:\\wt"), /do not share a common parent folder/);
});
(0, node_test_1.default)("cloning a group can keep the part its project paths have in common", async () => {
    const repo = absoluteProjectPath("src", "repo");
    const projectPaths = [path.join(repo, "packages", "a"), path.join(repo, "packages", "b")];
    // Shares a prefix with the old base, as sibling checkouts usually do.
    const newBase = absoluteProjectPath("src", "repo-copy");
    strict_1.default.deepEqual((0, store_1.getRebaseCandidates)(projectPaths).slice(0, 3), [
        path.join(repo, "packages"),
        repo,
        absoluteProjectPath("src")
    ]);
    strict_1.default.deepEqual(await clonePaths(projectPaths, newBase, repo), [
        path.join(newBase, "packages", "a"),
        path.join(newBase, "packages", "b")
    ]);
    await strict_1.default.rejects(() => clonePaths(projectPaths, newBase, absoluteProjectPath("elsewhere")), /does not contain every project/);
});
(0, node_test_1.default)("cloning a group with a project inside another does not depend on their order", async () => {
    const outer = absoluteProjectPath("src", "mono");
    const inner = path.join(outer, "app");
    const newBase = absoluteProjectPath("worktree");
    const newOuter = path.join(newBase, "mono");
    const newInner = path.join(newOuter, "app");
    strict_1.default.deepEqual(await clonePaths([outer, inner], newBase), [newOuter, newInner]);
    strict_1.default.deepEqual(await clonePaths([inner, outer], newBase), [newInner, newOuter]);
});
(0, node_test_1.default)("cloning a group whose projects share no common base is refused", async () => {
    const [first, second] = unrelatedProjectPaths();
    const store = createStoreWithChildren([
        {
            kind: "group",
            id: "repos",
            name: "Repos",
            children: [
                { kind: "project", id: "one", name: "One", projectPath: first },
                { kind: "project", id: "two", name: "Two", projectPath: second }
            ]
        }
    ]);
    await store.initialize();
    await strict_1.default.rejects(() => store.cloneGroupWithNewBase("repos", "Repos Copy", absoluteProjectPath("worktree")), /do not share a common parent folder/);
    // The rejected clone must not have been added to the tree.
    strict_1.default.equal(store.read().children.length, 1);
    strict_1.default.deepEqual(collectProjectPaths(store.read().children), [first, second]);
});
(0, node_test_1.default)("cloning a group is refused when a rebased path is already saved", async () => {
    const store = createStoreWithChildren([
        {
            kind: "group",
            id: "repos",
            name: "Repos",
            children: [
                {
                    kind: "project",
                    id: "one",
                    name: "One",
                    projectPath: absoluteProjectPath("src", "one")
                }
            ]
        },
        {
            kind: "project",
            id: "already-there",
            name: "Already There",
            projectPath: absoluteProjectPath("worktree", "one")
        }
    ]);
    await store.initialize();
    await strict_1.default.rejects(() => store.cloneGroupWithNewBase("repos", "Repos Copy", absoluteProjectPath("worktree")), /already saved as "Already There"/);
    strict_1.default.equal(store.read().children.length, 2);
});
(0, node_test_1.default)("changes made in two windows are both kept", async () => {
    const context = createStoreContext({});
    const first = new store_1.ProjectStore(context);
    const second = new store_1.ProjectStore(context);
    await first.initialize();
    await second.initialize();
    await first.addGroup("From first");
    await second.addGroup("From second");
    const names = (store) => store.read().children.map((node) => node.name);
    strict_1.default.deepEqual(names(second), ["From first", "From second"]);
    strict_1.default.equal(await first.reload(), true);
    strict_1.default.deepEqual(names(first), ["From first", "From second"]);
    strict_1.default.equal(await first.reload(), false);
});
(0, node_test_1.default)("simultaneous changes in one window are all kept", async () => {
    const store = createStoreWithChildren([]);
    await store.initialize();
    await Promise.all([store.addGroup("One"), store.addGroup("Two"), store.addGroup("Three")]);
    strict_1.default.deepEqual(store.read().children.map((node) => node.name), ["One", "Two", "Three"]);
});
(0, node_test_1.default)("a change that cannot be saved is not shown as saved", async () => {
    const context = createStoreContext({});
    const store = new store_1.ProjectStore(context);
    await store.initialize();
    const update = context.globalState.update;
    context.globalState.update = async () => {
        throw new Error("disk full");
    };
    await strict_1.default.rejects(() => store.addGroup("Lost"), /disk full/);
    strict_1.default.equal(store.read().children.length, 0);
    // A failure must not block later changes.
    context.globalState.update = update;
    await store.addGroup("Kept");
    strict_1.default.deepEqual(store.read().children.map((node) => node.name), ["Kept"]);
});
(0, node_test_1.default)("switching storage mode never overwrites items already stored there", async () => {
    await withStorageModes(async (setMode, globalDirectory) => {
        const names = (store) => store.read().children.map((node) => node.name);
        const first = createProfileStore(globalDirectory);
        const second = createProfileStore(globalDirectory);
        await first.initialize();
        await first.addGroup("First profile");
        await second.initialize();
        await second.addGroup("Second profile");
        setMode("global");
        strict_1.default.equal(await first.migrateStorageIfNeeded(), "copied");
        strict_1.default.equal(await first.migrateStorageIfNeeded(), "unchanged");
        strict_1.default.equal(await second.migrateStorageIfNeeded(), "usedExisting");
        strict_1.default.deepEqual(names(second), ["First profile"]);
        setMode("profile");
        strict_1.default.equal(await second.migrateStorageIfNeeded(), "usedExisting");
        strict_1.default.deepEqual(names(second), ["Second profile"]);
    });
});
(0, node_test_1.default)("a damaged global data file is set aside instead of blocking startup", async () => {
    await withStorageModes(async (setMode, globalDirectory) => {
        setMode("global");
        const dataFile = path.join(globalDirectory, "shelfy-data.json");
        for (const damaged of ['{"version":2,', "{}", '{"version":2,"children":[{"kind":"group"}]}']) {
            fs.writeFileSync(dataFile, damaged);
            const store = createProfileStore(globalDirectory);
            strict_1.default.match((await store.initialize()) ?? "", /damaged/);
            strict_1.default.deepEqual(store.read().children, []);
            const backups = fs.readdirSync(globalDirectory).filter((name) => name.includes(".damaged-"));
            strict_1.default.equal(backups.length, 1);
            strict_1.default.equal(fs.readFileSync(path.join(globalDirectory, backups[0]), "utf8"), damaged);
            await store.addGroup("New");
            const reopened = createProfileStore(globalDirectory);
            strict_1.default.equal(await reopened.initialize(), undefined);
            strict_1.default.equal(reopened.read().children.length, 1);
            // Only the data file and the backup remain, no temporary files.
            strict_1.default.equal(fs.readdirSync(globalDirectory).length, 2);
            fs.rmSync(path.join(globalDirectory, backups[0]));
        }
    });
});
(0, node_test_1.default)("a data file damaged while running is never overwritten by a change", async () => {
    await withStorageModes(async (setMode, globalDirectory) => {
        setMode("global");
        const dataFile = path.join(globalDirectory, "shelfy-data.json");
        const store = createProfileStore(globalDirectory);
        await store.initialize();
        await store.addGroup("Saved");
        fs.writeFileSync(dataFile, "{");
        await strict_1.default.rejects(() => store.addGroup("Another"), /damaged/);
        strict_1.default.equal(fs.readFileSync(dataFile, "utf8"), "{");
        strict_1.default.equal(store.read().children.length, 1);
    });
});
(0, node_test_1.default)("blank names are refused and other names are trimmed", async () => {
    const store = createStoreWithChildren(createTree());
    await store.initialize();
    await strict_1.default.rejects(() => store.addGroup("   "), /name is required/);
    await strict_1.default.rejects(() => store.renameGroup("frontend", " "), /name is required/);
    await strict_1.default.rejects(() => store.renameProject("root-tool", ""), /name is required/);
    await strict_1.default.rejects(() => store.addProject({ name: " ", projectPath: absoluteProjectPath("projects", "blank") }), /name is required/);
    strict_1.default.equal((await store.addGroup("  Tools ")).name, "Tools");
    await store.importData(store.exportData());
});
(0, node_test_1.default)("a Project Manager import saves each project once and can be exported", async () => {
    const shared = absoluteProjectPath("projects", "shared");
    const plain = absoluteProjectPath("projects", "plain");
    const data = (0, projectManagerImport_1.convertProjectManagerData)([
        { name: "Shared", rootPath: shared, tags: ["Work", "Web"], enabled: true },
        { name: "Shared again", rootPath: shared + path.sep, tags: ["Web"], enabled: true },
        { name: "Plain", rootPath: plain, tags: [] }
    ]);
    strict_1.default.deepEqual(data.children.map((node) => node.name), ["Plain", "Work"]);
    strict_1.default.deepEqual(collectProjectPaths(data.children), [plain, shared]);
    const store = createStoreWithChildren([]);
    await store.initialize();
    await store.importData(data);
    await store.importData(store.exportData());
    strict_1.default.throws(() => (0, projectManagerImport_1.convertProjectManagerData)([{ name: "No path" }]), /entry 1 has no name or path/);
});
(0, node_test_1.default)("manifest hides commands that need a tree item from the command palette", () => {
    const { commandPalette, "view/item/context": itemMenu, "view/title": titleMenu } = readManifest().contributes.menus;
    const hidden = new Set(commandPalette.filter((entry) => entry.when === "false").map((entry) => entry.command));
    const usableWithoutItem = new Set(["shelfy.addProject"]);
    for (const { command } of itemMenu) {
        strict_1.default.equal(hidden.has(command), !usableWithoutItem.has(command), command);
    }
    for (const { command } of titleMenu) {
        strict_1.default.equal(hidden.has(command), false, command);
    }
});
(0, node_test_1.default)("the personalization editor page keeps unusual names intact", () => {
    const label = "a $& $' {{NONCE}} </script> b";
    const html = (0, htmlTemplate_1.fillTemplate)("<script nonce='{{NONCE}}'>{{STATE}}</script>{{UNKNOWN}}", {
        NONCE: "n",
        STATE: (0, htmlTemplate_1.toScriptJson)({ label })
    });
    const match = /^<script nonce='n'>(.*?)<\/script>{{UNKNOWN}}$/.exec(html);
    strict_1.default.ok(match);
    strict_1.default.deepEqual(JSON.parse(match[1]), { label });
});
(0, node_test_1.default)("a group that cannot be cloned is recognised before asking for a folder", () => {
    strict_1.default.throws(() => (0, store_1.requireRebaseCandidates)([]), /no projects/);
    strict_1.default.throws(() => (0, store_1.requireRebaseCandidates)(unrelatedProjectPaths()), /do not share a common parent folder/);
    strict_1.default.equal((0, store_1.requireRebaseCandidates)([absoluteProjectPath("src", "one")])[0], absoluteProjectPath("src"));
});
(0, node_test_1.default)("opening a group in a new window covers all its projects", async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), "shelfy-test-"));
    try {
        const projects = ["one", "two"].map((name) => ({
            kind: "project",
            id: name,
            name,
            projectPath: absoluteProjectPath("src", name)
        }));
        const group = { kind: "group", id: "group-id", name: "Web: a/b", children: projects };
        const filePath = await (0, groupWorkspace_1.writeGroupWorkspaceFile)(directory, group, projects);
        strict_1.default.equal(path.basename(filePath), "Web_ a_b.code-workspace");
        const read = () => JSON.parse(fs.readFileSync(filePath, "utf8"));
        strict_1.default.deepEqual(read().folders.map((folder) => folder.path), projects.map((p) => p.projectPath));
        // Settings the user saved in that window survive the next time it is opened.
        fs.writeFileSync(filePath, JSON.stringify({ ...read(), settings: { "editor.tabSize": 2 } }));
        strict_1.default.equal(await (0, groupWorkspace_1.writeGroupWorkspaceFile)(directory, group, projects.slice(0, 1)), filePath);
        strict_1.default.equal(read().folders.length, 1);
        strict_1.default.deepEqual(read().settings, { "editor.tabSize": 2 });
    }
    finally {
        fs.rmSync(directory, { recursive: true, force: true });
    }
});
(0, node_test_1.default)("an exported configuration can always be imported again", async () => {
    const store = createStoreWithChildren([
        {
            kind: "group",
            id: "repos",
            name: "Repos",
            children: [
                {
                    kind: "project",
                    id: "one",
                    name: "One",
                    projectPath: absoluteProjectPath("src", "one")
                }
            ]
        }
    ]);
    await store.initialize();
    await store.cloneGroupWithNewBase("repos", "Repos Copy", absoluteProjectPath("worktree"));
    await store.importData(store.exportData());
    strict_1.default.equal(store.read().children.length, 2);
});
(0, node_test_1.default)("reordering is only possible in an unsorted, unfiltered edit mode", () => {
    strict_1.default.equal((0, treeBehavior_1.canReorderShelfyTree)(true, false, "none"), true);
    strict_1.default.equal((0, treeBehavior_1.canReorderShelfyTree)(true, false, "asc"), false);
    strict_1.default.equal((0, treeBehavior_1.canReorderShelfyTree)(true, false, "desc"), false);
    strict_1.default.equal((0, treeBehavior_1.canReorderShelfyTree)(true, true, "none"), false);
    strict_1.default.equal((0, treeBehavior_1.canReorderShelfyTree)(false, false, "none"), false);
});
(0, node_test_1.default)("drag and drop mime types follow reorderability, not edit mode alone", () => {
    strict_1.default.deepEqual((0, treeBehavior_1.getShelfyTreeMimeTypes)((0, treeBehavior_1.canReorderShelfyTree)(true, false, "asc")), []);
    strict_1.default.deepEqual((0, treeBehavior_1.getShelfyTreeMimeTypes)((0, treeBehavior_1.canReorderShelfyTree)(true, false, "none")), [
        treeBehavior_1.SHELFY_TREE_MIME
    ]);
});
function projectNode(id) {
    return { kind: "project", id, name: id, projectPath: absoluteProjectPath("projects", id) };
}
function groupNode(id, ...children) {
    return { kind: "group", id, name: id, children };
}
(0, node_test_1.default)("drop zones appear only where dropping on a row cannot reach", () => {
    const labels = (nodes, isTopLevel) => (0, treeBehavior_1.getDropZones)(nodes, isTopLevel).map((zone) => [zone.rowIndex, zone.label]);
    const nodes = [projectNode("a"), groupNode("f"), projectNode("b"), projectNode("c")];
    strict_1.default.deepEqual(labels([], true), []);
    strict_1.default.deepEqual(labels(nodes, true), [
        [1, 'Before "f"'],
        [2, 'After "f"'],
        [4, "End of list"]
    ]);
    // Dropping on a folder already means "at its end", so folders need no end zone.
    strict_1.default.deepEqual(labels(nodes, false), [
        [1, 'Before "f"'],
        [2, 'After "f"']
    ]);
    strict_1.default.deepEqual(labels([projectNode("a"), projectNode("b")], false), []);
});
(0, node_test_1.default)("dropping on a neighbouring project swaps the two in either direction", async () => {
    const dropBeside = async (nodeId, anchorId) => {
        const store = createStoreWithChildren(["a", "b", "c"].map(projectNode));
        await store.initialize();
        await store.placeNode(nodeId, { position: "beside", anchorId });
        return store.read().children.map((node) => node.id);
    };
    strict_1.default.deepEqual(await dropBeside("a", "b"), ["b", "a", "c"]);
    strict_1.default.deepEqual(await dropBeside("b", "a"), ["b", "a", "c"]);
    strict_1.default.deepEqual(await dropBeside("a", "c"), ["b", "c", "a"]);
    strict_1.default.deepEqual(await dropBeside("c", "a"), ["c", "a", "b"]);
});
(0, node_test_1.default)("drag and drop can reach every position from every starting point", () => {
    const siblings = [projectNode("a"), groupNode("f"), projectNode("b"), projectNode("c"), groupNode("g"), groupNode("h")];
    for (const isTopLevel of [true, false]) {
        for (const source of [...siblings.map((node) => node.id), "outside"]) {
            const list = structuredClone(siblings);
            const nodes = isTopLevel
                ? [...list, groupNode("parking", projectNode("outside"))]
                : [groupNode("container", ...list), projectNode("outside")];
            const container = isTopLevel ? undefined : "container";
            const siblingCount = isTopLevel ? nodes.length : list.length;
            // Everything a user can drop on in this container.
            const placements = [
                ...(0, treeBehavior_1.getDropZones)(isTopLevel ? nodes : list, isTopLevel).map((zone) => zone.placement),
                ...list
                    .filter((node) => node.kind === "project")
                    .map((node) => ({ position: "beside", anchorId: node.id })),
                { position: "inside", groupId: container }
            ];
            const reached = new Set();
            const sourceIndex = list.findIndex((node) => node.id === source);
            if (sourceIndex >= 0) {
                reached.add(sourceIndex);
            }
            for (const placement of placements) {
                const destination = (0, treeBehavior_1.resolvePlacement)(nodes, source, placement);
                if (destination) {
                    strict_1.default.equal(destination.parentGroupId, container);
                    reached.add(destination.targetIndex);
                }
            }
            const positions = sourceIndex >= 0 ? siblingCount : siblingCount + 1;
            strict_1.default.deepEqual([...reached].sort((left, right) => left - right), Array.from({ length: positions }, (_, index) => index), `Moving "${source}" (top level: ${isTopLevel})`);
        }
    }
});
(0, node_test_1.default)("a drop that changes nothing is neither an error nor saved", async () => {
    const context = createStoreContext({
        [STORAGE_KEY]: { version: 2, children: [groupNode("f", projectNode("x")), projectNode("a")] }
    });
    const store = new store_1.ProjectStore(context);
    await store.initialize();
    context.globalState.update = async () => {
        throw new Error("unexpected save");
    };
    strict_1.default.equal(await store.placeNode("f", { position: "inside", groupId: "f" }), false);
    strict_1.default.equal(await store.placeNode("f", { position: "before", anchorId: "f" }), false);
    strict_1.default.equal(await store.placeNode("f", { position: "before", anchorId: "a" }), false);
    strict_1.default.equal(await store.placeNode("a", { position: "beside", anchorId: "a" }), false);
    strict_1.default.equal(await store.placeNode("x", { position: "inside", groupId: "f" }), false);
    await strict_1.default.rejects(() => store.placeNode("f", { position: "beside", anchorId: "x" }), /into itself or one of its children/);
    await strict_1.default.rejects(() => store.placeNode("a", { position: "beside", anchorId: "gone" }), /not found/);
});
(0, node_test_1.default)("a drop lands next to its target even if another window changed the list", async () => {
    const context = createStoreContext({
        [STORAGE_KEY]: { version: 2, children: ["a", "b", "c"].map(projectNode) }
    });
    const store = new store_1.ProjectStore(context);
    const otherWindow = new store_1.ProjectStore(context);
    await store.initialize();
    await otherWindow.initialize();
    const added = await otherWindow.addGroup("New");
    await otherWindow.placeNode(added.id, { position: "before", anchorId: "a" });
    await store.placeNode("c", { position: "beside", anchorId: "b" });
    strict_1.default.deepEqual(store.read().children.map((node) => node.name), ["New", "a", "c", "b"]);
});
(0, node_test_1.default)("dropping onto a folder still places the item inside it", async () => {
    const store = createStoreWithChildren(createTree());
    await store.initialize();
    // "Backend" is an empty folder; dropping onto the row means "inside".
    await store.placeNode("root-tool", { position: "inside", groupId: "backend" });
    const backend = store.read().children.find((node) => node.id === "backend");
    if (!backend || backend.kind !== "group") {
        throw new Error("Expected backend group.");
    }
    strict_1.default.deepEqual(backend.children.map((node) => node.id), ["root-tool"]);
});
//# sourceMappingURL=editModeBehavior.test.js.map