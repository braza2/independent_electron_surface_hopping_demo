# Teaching independent-electron surface hopping with NO on Au(111)

## What should a student be able to explain?

Start with a puzzle. A molecule can acquire electron density as it approaches gold even if the electrons follow the ground state throughout the collision. **How can we tell whether the collision left the metal electronically excited?**

Design for a reader with one semester of quantum mechanics. Assume familiarity with vectors, eigenvalues and probabilities. Introduce molecular orbitals, potential energy surfaces (PESs), complex amplitudes and Slater determinants as they become useful. Keep a direct route to the collision for returning readers.

By the end, a student should be able to predict what changes when switching basis, explain why a proposed hop can fail, account for the outgoing energy, and judge whether a discrepancy with experiment points to the potential, the dynamics, or the sampling.

## Reading and interaction sequence

Open with the beam experiment and a short preview of the direct collision. Offer **Learn the theory** and **Explore the replay**. Link back to individual lessons from the spectrum, equations and PES explorer without losing the selected frame. Each lesson starts with a prediction, lets the student change one quantity, then reveals an explanation using the values on screen.

### 1. What is vibrating, and what is an orbital?

- Draw the beam preparation, collision and state-selective detection. An IR pulse prepares NO in vibrational state *v* = 3. Outgoing molecules contribute to measured branching ratios. Explain why one trajectory represents one encounter in a dilute beam, how many encounters build a distribution, and when coverage or NO–NO interactions would challenge that approximation.
- Separate the N–O distance *r*, center-of-mass height *z* and orientation θ. Synchronize a bond-length trace and a Morse potential with the molecular view. Contrast a stationary vibrational probability distribution with the classical oscillator used to initialize a trajectory. Show how the outgoing classical motion is assigned an approximate vibrational quantum number.
- Build a schematic molecular orbital from two atomic orbitals. Use opposite colors for wavefunction signs and a separate density view for |ψ|². Identify a node and compare bonding and antibonding combinations. Introduce the singly occupied π* manifold of neutral NO. Ask what adding an electron to an antibonding orbital should do to the preferred bond length, then compare neutral and anion bond curves.
- Explain the model reduction. The simulation tracks one effective affinity orbital for **additional** electron occupation. The remaining molecular electronic structure enters through fitted potentials. A zero affinity population is compatible with neutral, open-shell NO.

**Checkpoint.** Point to three different things in one drawing — the vibrational quantum number, the electronic orbital, and its occupation. Which of them does the beam experiment resolve here?

### 2. What evolves in time-dependent quantum mechanics?

Begin with an electron in two coupled wells. Use the same two-well drawing throughout the next three lessons. Label the localized basis |L⟩ and |R⟩. Introduce a state as a vector with complex components and a Hamiltonian as the operator generating time evolution.

1. Prepare one energy eigenstate. Advance time with iℏ ∂ψ/∂t = Hψ. Draw the phase factor exp(−iEt/ℏ) as a rotating arrow. The probability density stays fixed.
2. Prepare a localized state in symmetric coupled wells. Show its two energy components, their relative phase and the evolving left/right detection probabilities. Pause and change the common phase. Ask why the probabilities stay the same.
3. Compare a coherent equal superposition of energy eigenstates with an equal statistical mixture. The energy populations agree, while a localized measurement can distinguish the preparations. Introduce the density matrix and its off-diagonal elements here as an optional derivation.

**Checkpoint.** Students predict the result of turning off coupling for an initially localized electron. They should distinguish mixing of orbital character, coherent superposition, a statistical mixture, and an ensemble of stochastic trajectories. Define an *impurity orbital* in a metal model separately from a *mixed quantum state*.

### 3. Diabatic and adiabatic states at a frozen geometry

**Keep the clock stopped.** Tilt one well with a coordinate *q*. The localized states retain their physical labels as the tilt changes. These are the diabatic basis in this model. Diagonalizing the electronic Hamiltonian at each *q* gives the instantaneous adiabatic eigenstates.

Use the real symmetric matrix H = [[Eₗ(q), V], [V, Eᵣ(q)]]. Display its eigenvalues beside the live matrix.

    E± = (Eₗ + Eᵣ)/2 ± √[((Eₗ − Eᵣ)/2)² + V²]

- Plot dashed diabatic curves and solid adiabatic curves. Use line style for representation and color plus labeled weights for localized character. Move a shared coordinate cursor across the wells, curves and eigenvectors.
- Set V to zero, then increase it. At equal diagonal energies the gap is 2|V|. For nonzero V both eigenstates have equal left/right weights there. At exact degeneracy the eigenvectors are nonunique.
- Offer **Follow lower energy** and **Follow left character**. Students see the lower branch exchange character across the avoided crossing. These are ways to label states at successive geometries, before any equation of motion is solved.
- Freeze a particular physical wavefunction and switch basis. Transform its coefficients and the left-well projector together. Show that the predicted left-well probability is invariant, even when the displayed coefficient magnitudes change.

**Checkpoint.** Can the lower eigenstate change from mostly left to mostly right without switching energy branches? Ask for the same prediction using metal and molecular character.

### 4. What makes motion nonadiabatic?

Now turn on the clock. Drive the same two-level system through the crossing with a prescribed q(t). Start far from the crossing in the lower eigenstate. Hold the endpoints and coupling fixed, vary the sweep speed, and solve the time-dependent Schrödinger equation in the fixed localized basis. Project the same evolving state onto both bases at every step.

| What the student compares | What to look for |
| --- | --- |
| Slow passage through a finite gap | The state can follow one instantaneous eigenstate while its localization changes. |
| Fast passage | The state can retain its initial localization and emerge mainly on the other energy branch. |
| Intermediate passage | Amplitudes can develop on both branches. Plot both populations and their sum. |

Define **nonadiabatic transitions** through population transfer between instantaneous electronic eigenstates. Derive the moving-basis term −iℏ⟨φᵢ|∂ₜφⱼ⟩ in an expandable step. Vary the gap and sweep speed independently. Connect this term to the velocity coupling in the hop inspector. Keep the continuous quantum evolution visible before introducing stochastic trajectories.

**Checkpoint.** A student should be able to describe one passage in both bases and explain why changing representation alone cannot cause a transition.

### 5. How do we know the chosen diabatic states describe NO on gold?

Replace left/right localization with charge localization. Compare neutral NO plus the metal with NO⁻ plus a hole in the metal. Track conservation of total electron number. Then introduce the distinct one-electron basis of the Newns–Anderson model, with the NO affinity level at U₁ − U₀ relative to the Fermi reference and metal couplings wₖV. Keep the two-level illustration clearly labeled when expanding to the full band.

- **Test the choice of basis.** In a two-state example rotate a diagonal matrix through an adjustable angle. Many matrices have the same eigenvalues. First transform the observable consistently to show equivalence. Then hold a physical charge projector fixed and compare candidate Hamiltonians with the same spectrum. Charge predictions can differ. This explains why energies alone cannot identify a charge-transfer model.
- **Test the choice of subspace.** Ask what physics one affinity orbital omits. Look for correct large-distance limits, smooth charge character and couplings, held-out energies and gradients, and stable predictions when more orbitals are included. Distinguish a basis rotation from discarding states.
- **Connect to electronic structure.** Compare how the historical analytic fit and newer constrained-DFT-based work obtain charge-state information. Show what additional calculations constrain the fit. Use the fixed-site crossing map to explain alignment with the Fermi energy and why the seam alone cannot predict a hop.

**Checkpoint.** Given a fit that reproduces the ground-state energy, name one additional electronic observable and one scattering observable that would test it.

### 6. What does IESH add to quantum propagation?

Walk through one recorded 0.1 fs step using the existing equation panels. From the nuclear geometry build and diagonalize the one-electron Hamiltonian. Show the propagated orbitals, the occupied Slater determinant that sets the forces, the candidate replacements allowed by exclusion, the random draw and the directional kinetic energy test. Let students inspect the force before and after an accepted hop at the same geometry.

Use the first direct hop to put three easily confused numbers next to level 23.

| Quantity at 328.7 fs | Value | Question it answers |
| --- | ---: | --- |
| NO character | 0.63% | How much of this eigenvector lies on the molecular orbital? |
| Quantum population | 0.0197 | What occupation does the propagated state predict for this level? |
| Active occupation after the hop | 1 | Is this level occupied in the configuration used for the force? |

The bare NO affinity population, about 0.19 at this frame, is a separate projection of the propagated state. Let the student select any of the four quantities to see its definition and the corresponding highlighted basis vector or configuration.

## Visualization and implementation roadmap

Deliver each phase as a usable addition to the existing GitHub Pages tutorial. Keep the page client-side and use Pixi for the project environment. The first release pairs the theory lessons with the guided replay so students can test each idea immediately.

### Phase 1 — Theory and guided replay

- Add the lessons to `site/index.html` with short optional derivations in MathML. Isolate the two-state calculation from the full solver. Use an analytic fixed-H propagator and a converged time step for the sweep. Give students a reset for each experiment.
- In `site/js/app.js`, add guided playback alongside free playback. Start the guided example at approach. Pause at the first attempt, closest approach, next accepted hop and exit. Give each pause a prediction, **Reveal**, **Continue**, and a link to the relevant equation. Preserve the selected event when switching panels.
- Use recorded events to find stops. For the direct example the anchors are 0, 328.7, 352.4, 479.3 and 1096.2 fs. Capture exact bounce frames in future replays and label the sampled time for older ones. For long runs summarize clusters of hops and allow individual inspection. Handle zero hops, dissociation and timeouts explicitly.
- In `site/js/plots.js`, keep the full spectrum fixed throughout playback. Add a fixed Fermi-level zoom and a time–energy diagram colored by NO character with a shared cursor, hop arrows and distinct frustrated-attempt markers. Show occupied levels above and holes below the instantaneous ground filling. Use energy ordering for the plotted branches and label the time resolution of sampled data.

**Release check.** Run the direct and multiple-bounce examples side by side at the first attempt. Students can predict acceptance from 0.2155 versus 0.2086 eV and frustration from 0.1947 versus 0.2087 eV. The examples differ in incident energy and orientation, so use them to demonstrate the decision rule. Reserve causal comparisons for matched runs.

### Phase 2 — Energy, Hamiltonian and potential surfaces

- Add incoming, current and outgoing energy bars with a common reference. Show translation, vibration, rotation, lattice, electronic excitation and a signed interaction contribution. Derive the latter from the ground-surface energy after subtracting isolated bond and lattice potentials and the chosen reference. Check the sum against the independently recorded total. At a hop animate ΔK = −Δℰ at fixed geometry.
- Ask whether two accepted hops imply two lost vibrational quanta. Compare the direct run’s 0.2086 and 0.0241 eV gaps with its final vibrational assignment and with the adiabatic control. Explain the changing orbital energies between hops.
- Extend `site/js/equations.js` with a full bare/diagonalized matrix heatmap. Selecting an entry or eigenvector links it to the spectrum. Add the NO-projected density of states with normalized Gaussian broadening, a visible width in eV and a unit-area check. Compare 20, 40 and 80 metal levels at fixed geometry. Distinguish numerical smoothing from physical hybridization.
- Extend `site/js/potential-view.js` with maps of U₀, U₁, their difference, |V| and the many-electron ground surface from the occupied eigenvalues plus U₀. Add force arrows from the selected surface’s negative gradient in (r, z), a fading trajectory trail and event markers. Label the fixed site, orientation and slab of every projection. Cache grids by geometry and model settings.

**Release check.** At zero coupling recover the bare spectrum. Trace the same orbital through the matrix, spectrum and projected density. Verify the energy budget through approach, accepted and frustrated attempts, and exit.

### Phase 3 — Molecular motion and controlled comparisons

- Retain the side view and add a rotatable 3D view using recorded atomic coordinates. Offer a synchronized stretch inset, orientation arc, force arrows on N and O, adjustable magnification of Au displacements and a schematic halo keyed to affinity population. Label units, magnification and the halo’s meaning. A scalar population cannot reconstruct spatial electron density.
- Record per-atom force vectors in `site/js/simulation.js`. Version the replay format and regenerate examples. Hide unavailable overlays on older data. Keep quantitative readouts tied to physical coordinates.
- Provide two synchronized replays, with shared physical time or time relative to the first bounce. Start with direct IESH versus ground-state dynamics. Then offer moving/frozen Au, N-first/O-first, low/high incidence energy, weak/strong coupling and different hopping seeds. Show changed parameters and preserve the same initial conditions otherwise. Stop each trace at its own endpoint.
- For coupling comparisons, apply the scale consistently to the Hamiltonian, gradients and hopping calculations in a new worker run. Keep the existing fixed-geometry slider as a spectral probe. Cancel superseded work and prevent stale results from replacing a newer comparison.

**Release check.** Students can identify a nuclear energy-transfer pathway in the adiabatic run and explain why one matched pair motivates an ensemble. Switching views or magnification leaves the trajectory data invariant.

### Phase 4 — What does agreement with experiment test?

- Lead from one encounter to seed ensembles and then to beam-averaged branching ratios. Report sample size, scattering counts, unresolved outcomes, binning and denominator. Distinguish a fixed-geometry seed ensemble from averaging over beam conditions.
- Ask students to predict the effect of including multiple bounces before exposing both published series. Near 0.1 eV, the historical model’s *v* = 3 → 1 fraction changes from about 4.6% for single bounces to 43% for all trajectories. Compare PW91 and experiment, then explain how the PES shapes residence time and access to charge-transfer geometries.
- Keep PW91 as published benchmark data until a usable model, redistribution terms, required couplings, gradients and reference tests are available. A live PES comparison should use matched initial conditions and verify static cuts before comparing distributions.
- End with **Could I use IESH for another system?** Map the reusable propagation and hopping algorithm onto system-specific orbitals, charge states, metal spectrum, couplings, nuclear forces, beam conditions and observables. Sketch a candidate workflow from electronic-structure data through fitting and held-out validation. Ask what evidence would justify extra orbitals, spin, mixed initial states or explicit interactions. Treat these as separate research hypotheses.

## Verification and reading

- Add numerical checks to `scripts/check.mjs` for normalization, global-phase invariance, consistent basis transformations, the avoided-crossing gap, slow/fast sweep convergence, projected spectral weight, force gradients and energy closure. Preserve the existing reference checks and seeded outcomes. Use `pixi run --frozen check` and regenerate stored data with `pixi run --frozen examples` when the recording format changes.
- Use `pixi run --frozen serve` to test keyboard navigation, touch, reduced motion, narrow screens and the GitHub Pages project path. Supply text equivalents for canvas values and distinguish curves by more than color. Test playback, scrubbing, event jumps, reset and cancellation with all presets and a fresh worker run.
- Ask a first-course student to explain an avoided crossing, infer a hop outcome, and interpret the benchmark without opening the answers. Ask a more experienced reader to identify which model assumptions they would retest on another metal. Revise the first point where each reader loses the thread.

Start with the molecular picture and two-level dynamics. [NO molecular orbitals](https://chem.libretexts.org/Bookshelves/Inorganic_Chemistry/Map%3A_Inorganic_Chemistry_%28Housecroft%29/15%3A_The_Group_15_Elements/15.08%3A_Oxides_of_Nitrogen/15.8B%3A_Nitrogen_Monoxide_%28NO%29) · [Tokmakoff on two-level systems](https://chem.libretexts.org/Under_Construction/Purgatory/Time_Dependent_Quantum_Mechanics_and_Spectroscopy_2014e_%28Tokmakoff%29/02%3A_Introduction_to_Time-Dependent_Quantum_Mechanics/2.03%3A_Two-Level_Systems)

Follow the method from the 2009 papers to the implementation study by Gardner, Corken, Janke, Habershon and Maurer. [IESH algorithm](https://doi.org/10.1063/1.3125436) · [NO/Au Hamiltonian](https://doi.org/10.1063/1.3122989) · [Implementation and performance](https://doi.org/10.1063/5.0137137)

Compare the beam measurements and the later full-dimensional calculations using the [local benchmark data](site/data/benchmarks.json). [Golibrzuch et al. (2014)](https://doi.org/10.1063/1.4861660) · [Meng and Jiang (2025)](https://doi.org/10.1038/s41467-025-65513-5)
