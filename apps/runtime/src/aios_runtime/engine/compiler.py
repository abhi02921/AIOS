"""Graph-spec to LangGraph compiler."""

from __future__ import annotations

from collections.abc import Hashable
from typing import Any, TypedDict, cast

from langgraph.graph import END, StateGraph

from aios_runtime.executors.base import NodeRunner
from aios_runtime.executors.context import ExecutionContext
from aios_runtime.models.contracts import GraphNode, ResolvedSpec, RunState


class GraphState(TypedDict):
    input: dict[str, Any]
    nodes: dict[str, Any]
    meta: dict[str, Any]
    runtime: dict[str, Any]


def to_run_state(state: GraphState) -> RunState:
    return RunState.model_validate(state)


def from_run_state(state: RunState) -> GraphState:
    payload = state.model_dump()
    return GraphState(
        input=payload["input"],
        nodes=payload["nodes"],
        meta=payload["meta"],
        runtime=payload.get("runtime", {}),
    )


class Compiler:
    def __init__(self, ctx: ExecutionContext) -> None:
        self._ctx = ctx
        self._runner = NodeRunner(ctx)

    def build_graph(self, resolved: ResolvedSpec, checkpointer: Any) -> Any:
        spec = resolved.graphSpec
        graph = StateGraph(GraphState)
        routing_types = {"decision", "loop", "human_approval"}

        for node in spec.nodes:
            graph.add_node(node.id, self._make_node_handler(node))

        for node in spec.nodes:
            outgoing = [edge for edge in spec.edges if edge.source == node.id]
            if node.type == "parallel":
                join_id = node.properties.get("joinNodeId")
                if join_id:
                    graph.add_edge(node.id, join_id)
                elif outgoing:
                    graph.add_edge(node.id, outgoing[0].target)
                else:
                    graph.add_edge(node.id, END)
                continue

            if not outgoing:
                graph.add_edge(node.id, END)
                continue

            if node.type in routing_types:
                path_map: dict[str, str] = {}
                for edge in outgoing:
                    handle = edge.sourceHandle or "default"
                    path_map[handle] = edge.target
                graph.add_conditional_edges(
                    node.id,
                    lambda state, node_id=node.id: (
                        state["runtime"]
                        .get("lastRoutes", {})
                        .get(node_id, state["runtime"].get("lastRoute", "default"))
                    ),
                    cast(dict[Hashable, str], path_map),
                )
                continue

            target = next(
                (edge.target for edge in outgoing if edge.sourceHandle in (None, "default")),
                outgoing[0].target,
            )
            graph.add_edge(node.id, target)

        trigger = next(node for node in spec.nodes if node.type == "trigger")
        graph.set_entry_point(trigger.id)
        return graph.compile(checkpointer=checkpointer)

    def _make_node_handler(self, node: GraphNode):
        async def handler(state: GraphState) -> GraphState:
            run_state = to_run_state(state)
            updated = await self._runner.run_node(node, run_state)
            return from_run_state(updated)

        return handler
