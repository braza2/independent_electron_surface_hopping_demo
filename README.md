# NO scattering on Au(111)

An interactive, browser-only introduction to independent-electron surface hopping (IESH). Replay a single collision, inspect its adiabatic occupations, run new trajectories or an ensemble, and explore how the neutral and anion potentials enter the electronic Hamiltonian.

[Open the tutorial on GitHub Pages](https://braza2.github.io/independent_electron_surface_hopping_demo/).

Start with [six interactive theory lessons](https://braza2.github.io/independent_electron_surface_hopping_demo/#theory). Build an orbital, vary the relative phase of two energy components, and drive a two-level system through an avoided crossing. In the guided collision, predict whether the nuclei can supply the energy for a proposed hop.

The replay links the molecular view, orbital history, energy budget and five potential maps. Compare matched encounters in physical time or align their first bounces. The first-attempt exercise uses two different incoming conditions to illustrate the energy test.

The equation explorer follows the current replay frame. Inspect the Hamiltonian and change its coupling at fixed geometry, compare the active surface and force before and after a hop, or step through the electronic phase factor. The hop inspector exposes the recorded overlap ratio, probability draw, and the directional kinetic energy test.

## Run locally

```sh
pixi run serve
```

Open [localhost:8000](http://127.0.0.1:8000). The site uses static HTML, CSS, JavaScript modules, and local data. The live numerical engine runs in a Web Worker. It uses no service backend.

```sh
pixi run check
pixi run examples
```

The check verifies energies and gradients against a historical Fortran PES reference. It also checks two-level propagation, projected spectral weight, the eigensolver, momentum adjustment and energy accounting. The examples task regenerates the version 3 replays, including force vectors and exact bounce samples. The stored benchmark data came from the published source workbook for Figure 3 and Supplementary Figure 8. Provenance is included in [benchmarks.json](site/data/benchmarks.json).

## GitHub Pages

The workflow publishes `site/` on pushes to `main` or when run manually. To deploy a fork, select **GitHub Actions** as the publishing source in the fork’s Pages settings. All paths are relative to the project’s Pages URL.

## Scientific scope

- The live engine uses the 2009 Newns–Anderson description, the original analytic NO/Au(111) potentials and refitted Fortran coupling, an ideal four-layer Au slab, and a 7 eV Gauss–Legendre metal band. See [the original IESH method](https://doi.org/10.1063/1.3125436) and [the potential model](https://doi.org/10.1063/1.3122989).
- The live examples start with a cold slab at a fixed impact site, normal incidence, and a fixed initial vibrational phase. A seed changes the hop draws while preserving the incoming conditions. The moving slab holds its bottom layer fixed, including during momentum rescaling.
- Energy plots use the gas-phase Morse potential for the vibrational contribution. Electronic excitation is measured relative to the instantaneous ground occupation. During the encounter the full conserved energy also contains the molecule–surface interaction.
- The fixed-geometry potential plots use the same analytic model. The replay shows quantities evaluated on the changing molecular and slab geometry. Its overlay on the crossing map is a projection onto the selected reference slice.
- The later PW91 model and experiments are published comparisons, with separate single-bounce and all-trajectory simulation branches. The live engine runs the historical model. See [Meng and Jiang (2025)](https://doi.org/10.1038/s41467-025-65513-5) and [the multiple-bounce diagnosis](https://doi.org/10.1063/1.4861660).
