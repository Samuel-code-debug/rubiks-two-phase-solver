# rubiks-two-phase-solver

A Kociemba two-phase Rubik's Cube solver in one TypeScript file, with no dependencies. It answers a
whole set in a single run: each instance's scrambled cube is read from `<input>/<id>/cube.txt` and
its solution is written to `<output>/<id>/solution.txt`, as moves in the half-turn metric.

The search is bounded by a node count, never by the clock, so two runs of the same set write the
same bytes. Phase 1 drives the cube into the subgroup `<U, D, R2, F2, L2, B2>` using pruning tables
over corner orientation, edge orientation and the UD-slice positions; phase 2 finishes it with
pruning tables over the corner, UD-edge and slice-edge permutations. Each phase-1 solution found is
completed by a shortest-phase-2 search, and the solver keeps lowering its target length until the
budget runs out, so the answer is always finished and always as short as the budget allowed.

Built for make.fun's [Build the best Rubik's Cube solver](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129) bounty.

## Run it

```sh
mkdir -p out
MAKEFUN_INPUT_DIR=/path/to/a/set/input MAKEFUN_OUTPUT_DIR=out node main.ts
```

`MAKEFUN_DEBUG=1` prints the tables' build time and each instance's move count and node counts to
standard error; it changes no output.

## Licence

MIT, see `LICENSE`.
