"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.SHELFY_TREE_MIME = void 0;
exports.isShelfyTreeEditable = isShelfyTreeEditable;
exports.canReorderShelfyTree = canReorderShelfyTree;
exports.getShelfyTreeMimeTypes = getShelfyTreeMimeTypes;
exports.getProjectRowCommandDefinition = getProjectRowCommandDefinition;
exports.getDropZones = getDropZones;
exports.resolvePlacement = resolvePlacement;
exports.getMoveDestinations = getMoveDestinations;
exports.getAdjacentMoveTargets = getAdjacentMoveTargets;
exports.getAdjacentScriptMoveTargets = getAdjacentScriptMoveTargets;
exports.SHELFY_TREE_MIME = "application/vnd.code.tree.shelfyView";
function isShelfyTreeEditable(editMode, hasFilter) {
    return editMode && !hasFilter;
}
/**
 * Manual ordering is only meaningful when the tree renders its stored order.
 * While a sort is active the displayed order is a view over the data, so drop
 * indices would not match what the user sees.
 */
function canReorderShelfyTree(editMode, hasFilter, sortMode) {
    return isShelfyTreeEditable(editMode, hasFilter) && sortMode === "none";
}
function getShelfyTreeMimeTypes(reorderEnabled) {
    // VS Code snapshots tree drag/drop MIME types when the controller is
    // registered, so reorderability toggles recreate the tree view.
    return reorderEnabled ? [exports.SHELFY_TREE_MIME] : [];
}
function getProjectRowCommandDefinition(editMode) {
    if (editMode) {
        return undefined;
    }
    return {
        command: "shelfy.openProjectFromRow",
        title: "Open Project"
    };
}
/**
 * Insertion points that need their own row. Dropping onto a project means "beside
 * it" and onto a folder "inside it, at the end", which leaves the slots next to a
 * folder, and the end of the top level, otherwise unreachable.
 */
function getDropZones(nodes, isTopLevel) {
    const zones = [];
    nodes.forEach((node, index) => {
        const previous = nodes[index - 1];
        if (node.kind === "group") {
            zones.push({
                rowIndex: index,
                label: `Before "${node.name}"`,
                placement: { position: "before", anchorId: node.id }
            });
        }
        else if (previous?.kind === "group") {
            zones.push({
                rowIndex: index,
                label: `After "${previous.name}"`,
                placement: { position: "after", anchorId: previous.id }
            });
        }
    });
    if (isTopLevel && nodes.length > 0) {
        zones.push({
            rowIndex: nodes.length,
            label: "End of list",
            placement: { position: "inside", groupId: undefined }
        });
    }
    return zones;
}
/**
 * Resolves a placement to an index in the target container as it is once the
 * source has been taken out. Returns undefined when nothing would change.
 *
 * "beside" follows the drag direction: moving down a list lands after the anchor,
 * since landing before the next row would leave the source where it already is.
 */
function resolvePlacement(nodes, sourceId, placement) {
    const source = findNodeInfo(nodes, sourceId);
    if (!source) {
        throw new Error("Dragged item not found.");
    }
    let parentGroupId;
    let index;
    if (placement.position === "inside") {
        if (placement.groupId === sourceId) {
            return undefined;
        }
        parentGroupId = placement.groupId;
        if (parentGroupId === undefined) {
            index = nodes.length;
        }
        else {
            const target = findNodeInfo(nodes, parentGroupId)?.node;
            if (target?.kind !== "group") {
                throw new Error("Drop target group not found.");
            }
            index = target.children.length;
        }
    }
    else {
        if (placement.anchorId === sourceId) {
            return undefined;
        }
        const anchor = findNodeInfo(nodes, placement.anchorId);
        if (!anchor) {
            throw new Error("Drop target not found.");
        }
        parentGroupId = anchor.parentGroupId;
        const movingDown = source.parentGroupId === parentGroupId && source.index < anchor.index;
        const after = placement.position === "after" || (placement.position === "beside" && movingDown);
        index = after ? anchor.index + 1 : anchor.index;
    }
    if (source.parentGroupId !== parentGroupId) {
        return { parentGroupId, targetIndex: index };
    }
    const targetIndex = source.index < index ? index - 1 : index;
    return targetIndex === source.index ? undefined : { parentGroupId, targetIndex };
}
function getMoveDestinations(nodes, sourceNodeId) {
    const source = findNodeInfo(nodes, sourceNodeId);
    if (!source) {
        return [];
    }
    const destinations = [];
    if (source.parentGroupId !== undefined) {
        destinations.push({
            label: "Root",
            description: "Top level",
            targetGroupId: undefined,
            targetIndex: nodes.length
        });
    }
    collectGroupDestinations(nodes, source, [], destinations);
    return destinations;
}
function getAdjacentMoveTargets(nodes, sourceNodeId) {
    const source = findNodeInfo(nodes, sourceNodeId);
    if (!source) {
        return {
            up: undefined,
            down: undefined
        };
    }
    return {
        up: source.index > 0
            ? {
                parentGroupId: source.parentGroupId,
                targetIndex: source.index - 1
            }
            : undefined,
        down: source.index < source.siblingCount - 1
            ? {
                parentGroupId: source.parentGroupId,
                targetIndex: source.index + 1
            }
            : undefined
    };
}
function getAdjacentScriptMoveTargets(scripts, sourceScriptId) {
    const sourceIndex = scripts?.findIndex((script) => script.id === sourceScriptId) ?? -1;
    const siblingCount = scripts?.length ?? 0;
    if (sourceIndex < 0) {
        return {
            up: undefined,
            down: undefined
        };
    }
    return {
        up: sourceIndex > 0
            ? {
                parentGroupId: undefined,
                targetIndex: sourceIndex - 1
            }
            : undefined,
        down: sourceIndex < siblingCount - 1
            ? {
                parentGroupId: undefined,
                targetIndex: sourceIndex + 1
            }
            : undefined
    };
}
function collectGroupDestinations(nodes, source, parentNames, destinations) {
    for (const node of nodes) {
        if (node.kind !== "group") {
            continue;
        }
        if (isValidGroupDestination(node, source)) {
            destinations.push({
                label: node.name,
                description: parentNames.length > 0 ? parentNames.join(" / ") : "Top level",
                targetGroupId: node.id,
                targetIndex: node.children.length
            });
        }
        collectGroupDestinations(node.children, source, [...parentNames, node.name], destinations);
    }
}
function isValidGroupDestination(group, source) {
    if (group.id === source.parentGroupId) {
        return false;
    }
    if (source.node.kind === "group" && containsGroupId(source.node, group.id)) {
        return false;
    }
    return true;
}
function containsGroupId(group, groupId) {
    if (group.id === groupId) {
        return true;
    }
    return group.children.some((child) => child.kind === "group" && containsGroupId(child, groupId));
}
function findNodeInfo(nodes, sourceNodeId, parentGroupId = undefined) {
    for (let index = 0; index < nodes.length; index += 1) {
        const node = nodes[index];
        if (node.id === sourceNodeId) {
            return {
                node,
                parentGroupId,
                index,
                siblingCount: nodes.length
            };
        }
        if (node.kind === "group") {
            const nested = findNodeInfo(node.children, sourceNodeId, node.id);
            if (nested) {
                return nested;
            }
        }
    }
    return undefined;
}
//# sourceMappingURL=treeBehavior.js.map