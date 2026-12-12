# The spaces

Every space that Jeff Weeks' Curved Spaces ships with, and which of them are fun to fly around in. Read from the
program's source (`CurvedSpaces-Src.zip` at geometrygames.org/CurvedSpaces, folder
`Source - common/Resources/Sample Spaces/`), with The Shape of Space (3rd edition) for the pictures behind them.
Credit for the spaces and their generators goes to Curved Spaces. We'll write our own matrices from the maths and
won't copy the `.gen` files.

## How Curved Spaces describes a space

- Each space is a `.gen` file: comments, then a few 4×4 matrices, its _generators_. Vectors are rows, so a flat
  translation sits in the bottom row.
  - A flat space uses affine matrices.
  - A spherical one uses rotations of R⁴, which act on the 3-sphere.
  - A hyperbolic one uses Lorentz matrices, which act on the hyperboloid.
- From the generators the program builds the whole group, the room (the _Dirichlet domain_: every point nearer
  the base point than to any copy of it), and which face is glued to which.
- So a whole space is "a handful of matrices", in all three geometries. That's the engine to copy (see the end).

## Curved Spaces' rhombic dodecahedral space

It's `Flat/Torus Rhombic Dodecahedron.gen`: a plain 3-torus, translations (1,1,0), (0,1,1) and (1,0,1), with no
turn. On our page that's twist 1. Twists 2 and 4 are our own spaces, which is fine: they're real flat spaces, and
the tests prove it.

## The catalogue

47 distinct spaces. The `Basic/` and `Shape of Space, 3rd edition/` folders only repeat these under other names.

### Flat (15): infinitely many copies, all the same size

| Space                         | Room                 | Gluing                                                   |
| ----------------------------- | -------------------- | -------------------------------------------------------- |
| Cubic 3-torus                 | cube                 | straight across                                          |
| Generic 3-torus               | slanted box          | straight across                                          |
| Hexagonal 3-torus             | hexagonal prism      | straight across                                          |
| Rhombic dodecahedron 3-torus  | rhombic dodecahedron | straight across (our twist 1)                            |
| Truncated octahedron 3-torus  | truncated octahedron | straight across                                          |
| Half-turn space               | cube                 | half-turn corkscrew along z                              |
| Quarter-turn space            | cube                 | quarter-turn corkscrew along z                           |
| Third-turn space              | hexagonal prism      | third-turn corkscrew along z                             |
| Sixth-turn space              | hexagonal prism      | sixth-turn corkscrew along z                             |
| Hantzsche–Wendt               | cube                 | half turns about all three axes                          |
| Cubic Klein space             | cube                 | floor to ceiling with a side-to-side flip (mirror image) |
| Hexagonal Klein space         | hexagonal prism      | mirror flips, no extras                                  |
| Klein with inversion          | hexagonal prism      | mirror flips, core circles reversed                      |
| Klein with swap               | hexagonal prism      | mirror flips, the two crosscaps swapped                  |
| Klein with swap and inversion | hexagonal prism      | both                                                     |

The first ten are orientable: every copy is the room turned. The five Klein spaces aren't: some copies are the
room's mirror image.

### Spherical (27): finitely many copies, and far ones come back magnified

| Space                                                        | Room                                                               | Copies to fill the 3-sphere |
| ------------------------------------------------------------ | ------------------------------------------------------------------ | --------------------------- |
| 3-sphere                                                     | the whole thing (no gluing)                                        | 1                           |
| Projective 3-space                                           | half the 3-sphere, opposite points glued                           | 2                           |
| Lens spaces L(p,1), for p = 3, 4, 5, 6, 7, 8, 12, 17, 24     | a lens; top and bottom glued with a 1/p turn                       | p                           |
| Tetrahedral space, which is L(5,2)                           | tetrahedron (the 5-cell)                                           | 5                           |
| Quaternionic space (binary dihedral 2, the "spherical cube") | cube, opposite faces glued with a quarter turn (the tesseract)     | 8                           |
| Binary dihedral 3, 4, 6, 8, 12 (prism spaces)                | 6-, 8-, 12-, 16- and 24-sided prisms                               | 12, 16, 24, 32, 48          |
| Octahedral space (binary tetrahedral)                        | octahedron (the 24-cell)                                           | 24                          |
| Truncated cube space (binary octahedral)                     | truncated cube                                                     | 48                          |
| Poincaré dodecahedral space (binary icosahedral)             | dodecahedron, opposite faces glued with a 1/10 turn (the 120-cell) | 120                         |
| Mirrored lenses 4, 6, 8, 12, 24                              | a lens with mirror faces (a kaleidoscope)                          | —                           |
| Mirrored tetrahedron                                         | right-angled tetrahedron with mirror faces                         | —                           |

The mirrored ones are orbifolds, not manifolds: the walls are mirrors, not glue.

### Hyperbolic (5): copies multiply without end and shrink fast

| Space                                                   | Room                             | Gluing                                                     |
| ------------------------------------------------------- | -------------------------------- | ---------------------------------------------------------- |
| Seifert–Weber space                                     | dodecahedron, dihedral angle 72° | opposite faces with a 3/10 turn; 5 rooms meet at each edge |
| Mirrored right-angled dodecahedron                      | dodecahedron, all angles 90°     | every face a mirror; 4 rooms meet at each edge             |
| Smallest known hyperbolic manifold (the Weeks manifold) | irregular                        | 6 generators                                               |
| Second smallest known                                   | irregular                        | 8 generators                                               |
| Third smallest known                                    | irregular                        | 4 generators                                               |

## The fun ones

In the order I'd build them, from what each one shows you:

1. **The flat stars** need no new geometry and fit the room we already have.
   - **Quarter-turn**: the corkscrew reads at a glance, since every row of copies is turned 90° from the last.
   - **Hantzsche–Wendt**: half turns about all three axes, so no direction looks plain.
   - **Klein spaces**: some copies are mirror images, and the orange arrow shows left and right swapping.
2. **The 3-sphere and projective 3-space** are the first curvature.
   - In the 3-sphere, with nothing in the way you see the back of your own head, and the point opposite you
     fills the sky.
   - Projective space is the same with opposite points glued, so you meet yourself halfway round.
3. **The Poincaré dodecahedral space** is the famous one: 120 dodecahedra fill the 3-sphere. It's finite, so the
   copies are countable, and the far ones swell back up.
4. **Lens spaces L(p,1) with large p** (12, 17, 24): a ring of thin turned lenses stacked into a spiralling
   tower that closes back on itself.
5. **The mirrored dodecahedron** is the easiest hyperbolic space, since it uses only reflections. Right-angled
   dodecahedra in mirrors look like a hyperbolic crystal.
6. **The Seifert–Weber space** looks the most alien. Five rooms meet at each edge where flat space has room for
   only four, and the copies multiply and shrink to nothing.
7. **The Weeks manifold**: the smallest known hyperbolic space, named for Jeff Weeks himself. Its room is
   irregular and its gluings aren't obvious, which makes it a good final exam for the engine.
8. **The octahedral and quaternionic spaces**: the 24-cell and the tesseract. Regular and calm, they're good
   between the wild ones.

Less fun, and worth leaving for later:

- the generic, hexagonal and truncated octahedron tori: grids, prettier rooms aside
- the prism spaces: much like the lens towers
- the second and third smallest hyperbolic manifolds: irregular rooms like Weeks', with less of a story

## The engine this points to

One method for every space, the one Curved Spaces itself is built on:

1. **Generators in, group out.** Multiply the generators until every element that moves the base point less
   than some distance is found.
2. **The room.** Its faces are the planes halfway between the base point and each nearby copy of it. Keep only
   the planes that bound the room. Each face knows the group element that carries the room across it.
3. **The march.** Step along the ray inside the room. When the ray leaves through a face, apply that face's
   element to the point and the direction, then carry on, counting the walls crossed.
4. **The geometry.** Points are 4-vectors, and only "move along the ray", "distance" and "the halfway plane"
   change with curvature (flat, spherical or hyperbolic), so they live in a few small functions.

Test each space the same way:

- every face's element carries it onto its partner face
- copies of the room fill space without overlapping (for the finite spaces, the count matches the group's order)
- for the flat spaces, the march agrees with the lattice method we already have

## Two layers: the space, and the warps

The donut tori and spin spaces aren't glued spaces like the ones above. They bend the _contents_, not the space
the ray travels through. They sit in a second layer of the same renderer, and the two stack:

- **Space** (where the ray goes): flat, spherical or hyperbolic, plus the room's gluing. Covered by the engine
  above, which is in `src/space/curved.ts`.
- **Contents** (what's drawn): the room's things, optionally seen through a warp.
  - **Torus**: toroidal coordinates turn a box that wraps two ways into the inside of a donut. Hilbert pipes bend
    round the ring, ribbon tunnels twist along the tube, and the tube becomes a space to fly down forever.
  - **Spin**: a twist about an axis that grows along it. It's also a cheap fake of the flat turn spaces.

At each step of the march:

1. the space layer settles which room the point is in, and brings it into that room's frame
2. the warp bends the point
3. the shapes give their distance from it

Warps stretch distances, so the march takes shorter steps while one is on. You can fly a donut tunnel inside the
Poincaré space, or a spin room in a quarter-turn space.
