import { GroupNodeData, NodeData, ProjectScriptData } from "./model";

export const SHELFY_TREE_MIME = "application/vnd.code.tree.shelfyView";

export type ProjectRowCommandDefinition = {
  command: "shelfy.openProjectFromRow";
  title: "Open Project";
};

export type MoveDestination = {
  label: string;
  description: string;
  targetGroupId: string | undefined;
  targetIndex: number;
};

export type AdjacentMoveTarget = {
  parentGroupId: string | undefined;
  targetIndex: number;
};

export type AdjacentMoveTargets = {
  up: AdjacentMoveTarget | undefined;
  down: AdjacentMoveTarget | undefined;
};

export function isShelfyTreeEditable(editMode: boolean, hasFilter: boolean): boolean {
  return editMode && !hasFilter;
}

/**
 * Manual ordering is only meaningful when the tree renders its stored order.
 * While a sort is active the displayed order is a view over the data, so drop
 * indices would not match what the user sees.
 */
export function canReorderShelfyTree(
  editMode: boolean,
  hasFilter: boolean,
  sortMode: "none" | "asc" | "desc"
): boolean {
  return isShelfyTreeEditable(editMode, hasFilter) && sortMode === "none";
}

export function getShelfyTreeMimeTypes(reorderEnabled: boolean): readonly string[] {
  // VS Code snapshots tree drag/drop MIME types when the controller is
  // registered, so reorderability toggles recreate the tree view.
  return reorderEnabled ? [SHELFY_TREE_MIME] : [];
}

export function getProjectRowCommandDefinition(
  editMode: boolean
): ProjectRowCommandDefinition | undefined {
  if (editMode) {
    return undefined;
  }

  return {
    command: "shelfy.openProjectFromRow",
    title: "Open Project"
  };
}

/**
 * Where to put a node, named by another node rather than by index: another window
 * may have changed the list since it was displayed.
 */
export type NodePlacement =
  | { position: "before" | "after" | "beside"; anchorId: string }
  | { position: "inside"; groupId: string | undefined };

export type DropZone = {
  /** Index of the displayed row this zone is rendered above. */
  rowIndex: number;
  label: string;
  placement: NodePlacement;
};

/**
 * Insertion points that need their own row. Dropping onto a project means "beside
 * it" and onto a folder "inside it, at the end", which leaves the slots next to a
 * folder, and the end of the top level, otherwise unreachable.
 */
export function getDropZones(nodes: readonly NodeData[], isTopLevel: boolean): DropZone[] {
  const zones: DropZone[] = [];

  nodes.forEach((node, index) => {
    const previous = nodes[index - 1];
    if (node.kind === "group") {
      zones.push({
        rowIndex: index,
        label: `Before "${node.name}"`,
        placement: { position: "before", anchorId: node.id }
      });
    } else if (previous?.kind === "group") {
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
export function resolvePlacement(
  nodes: NodeData[],
  sourceId: string,
  placement: NodePlacement
): { parentGroupId: string | undefined; targetIndex: number } | undefined {
  const source = findNodeInfo(nodes, sourceId);
  if (!source) {
    throw new Error("Dragged item not found.");
  }

  let parentGroupId: string | undefined;
  let index: number;

  if (placement.position === "inside") {
    if (placement.groupId === sourceId) {
      return undefined;
    }

    parentGroupId = placement.groupId;
    if (parentGroupId === undefined) {
      index = nodes.length;
    } else {
      const target = findNodeInfo(nodes, parentGroupId)?.node;
      if (target?.kind !== "group") {
        throw new Error("Drop target group not found.");
      }
      index = target.children.length;
    }
  } else {
    if (placement.anchorId === sourceId) {
      return undefined;
    }

    const anchor = findNodeInfo(nodes, placement.anchorId);
    if (!anchor) {
      throw new Error("Drop target not found.");
    }

    parentGroupId = anchor.parentGroupId;
    const movingDown = source.parentGroupId === parentGroupId && source.index < anchor.index;
    const after =
      placement.position === "after" || (placement.position === "beside" && movingDown);
    index = after ? anchor.index + 1 : anchor.index;
  }

  if (source.parentGroupId !== parentGroupId) {
    return { parentGroupId, targetIndex: index };
  }

  const targetIndex = source.index < index ? index - 1 : index;
  return targetIndex === source.index ? undefined : { parentGroupId, targetIndex };
}

export function getMoveDestinations(
  nodes: NodeData[],
  sourceNodeId: string
): MoveDestination[] {
  const source = findNodeInfo(nodes, sourceNodeId);
  if (!source) {
    return [];
  }

  const destinations: MoveDestination[] = [];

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

export function getAdjacentMoveTargets(
  nodes: NodeData[],
  sourceNodeId: string
): AdjacentMoveTargets {
  const source = findNodeInfo(nodes, sourceNodeId);
  if (!source) {
    return {
      up: undefined,
      down: undefined
    };
  }

  return {
    up:
      source.index > 0
        ? {
            parentGroupId: source.parentGroupId,
            targetIndex: source.index - 1
          }
        : undefined,
    down:
      source.index < source.siblingCount - 1
        ? {
            parentGroupId: source.parentGroupId,
            targetIndex: source.index + 1
          }
        : undefined
  };
}

export function getAdjacentScriptMoveTargets(
  scripts: readonly ProjectScriptData[] | undefined,
  sourceScriptId: string
): AdjacentMoveTargets {
  const sourceIndex = scripts?.findIndex((script) => script.id === sourceScriptId) ?? -1;
  const siblingCount = scripts?.length ?? 0;

  if (sourceIndex < 0) {
    return {
      up: undefined,
      down: undefined
    };
  }

  return {
    up:
      sourceIndex > 0
        ? {
            parentGroupId: undefined,
            targetIndex: sourceIndex - 1
          }
        : undefined,
    down:
      sourceIndex < siblingCount - 1
        ? {
            parentGroupId: undefined,
            targetIndex: sourceIndex + 1
          }
        : undefined
  };
}

type NodeInfo = {
  node: NodeData;
  parentGroupId: string | undefined;
  index: number;
  siblingCount: number;
};

function collectGroupDestinations(
  nodes: NodeData[],
  source: NodeInfo,
  parentNames: string[],
  destinations: MoveDestination[]
): void {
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

function isValidGroupDestination(group: GroupNodeData, source: NodeInfo): boolean {
  if (group.id === source.parentGroupId) {
    return false;
  }

  if (source.node.kind === "group" && containsGroupId(source.node, group.id)) {
    return false;
  }

  return true;
}

function containsGroupId(group: GroupNodeData, groupId: string): boolean {
  if (group.id === groupId) {
    return true;
  }

  return group.children.some((child) => child.kind === "group" && containsGroupId(child, groupId));
}

function findNodeInfo(
  nodes: NodeData[],
  sourceNodeId: string,
  parentGroupId: string | undefined = undefined
): NodeInfo | undefined {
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
