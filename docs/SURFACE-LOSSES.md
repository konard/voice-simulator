# Oral surface losses

A tongue, palate, tooth or lip edit changes the damping of pressure waves
as they pass the corresponding part of the mouth. The same glottal source
can therefore produce different output samples. The solver computes them
from the moving tract and the air inside it. There are no recorded vowels
or learned filters in this model.

## Editing a voice

Set these fields under `anatomy` in a [voice file](VOICE-PARAMETERS.md)
or directly under `head` in synthesis options. For example, try
`head: { surfaceMoisture: 0.9, palateLoss: 0.7, tongueLoss: 1.5 }` with
`solver: 'fdtd3d'`. Keep the utterance, geometry, solver, sample rate,
microphone and seed fixed when comparing two settings.

| Head field        | Default | Range | Meaning                                                        |
| ----------------- | ------: | ----: | -------------------------------------------------------------- |
| `surfaceMoisture` |     0.5 |   0–1 | Fraction of oral surface covered by a film                     |
| `tongueLoss`      |       1 |   0–2 | Relative damping below the oral centreline                     |
| `palateLoss`      |       1 |   0–2 | Relative damping above the oral centreline                     |
| `toothLoss`       |       1 |   0–2 | Relative damping in the incisor row                            |
| `lipLoss`         |       1 |   0–2 | Relative damping from the front of the teeth to the mouth exit |

All five quantities are dimensionless. Neutral settings use the existing
wall coefficients without allocating a profile. Setting `teeth: false`
removes the incisor contribution. Setting `head.wallLoss` to zero removes
this loss mechanism throughout the tract.

## Assumptions and resolution

The film is a simple model of parallel patches. We assume that a wet
patch dissipates twice as much as a dry patch, then divide the area-weighted
mean by its value at half coverage. The local factor is therefore
`materialLoss × (1 + surfaceMoisture) / 1.5`. This ratio is an exploratory
choice. It has no calibration to measured tissue or saliva properties.
The model does not transport liquid, simulate droplets, track individual
tooth surfaces or predict a speaker's hydration.

- **3D FDTD.** The bent tract centreline and incisor mask locate material
  regions in the voxel model. A voxel crossing the centreline receives a
  mixture of upper and lower material. On each shape update the solver
  estimates wall contact from the air fraction `f` of each tract cell.
  Start with `6f` and subtract `min(f, neighbourFill)` for each open
  neighbouring link. Divide by `f` and clamp to [0, 1]. A full cell
  surrounded by full cells keeps the baseline coefficient. A cell with
  a whole face exposed receives the local factor. Intermediate contact
  interpolates between those limits. Each link uses the mean of its two
  endpoint factors in the existing boundary loss formula. Material
  locations use rest geometry while the contact weights move with the
  airway. Nasal, side cavity and exterior cells retain their original
  coefficients. WebGPU receives the updated link damping with each
  shape change.
- **2D FDTD.** Each column scales the wall admittance by the local
  factor. The sheet averages tongue and palate equally.
- **Waveguide and tube transfer.** Scale the boundary-layer loss of
  each tract section before combining sections. The explicit constant
  `loss` override in `tubeTransfer` still takes precedence. Both reduced
  solvers integrate material coverage by length, so the teeth still
  contribute when an incisor is thinner than a section. Neither reduced
  solver can distinguish an upper edit from an equal lower edit.

## Reproducing the signal check

Run `node experiments/issue-83-surface-losses.mjs` and compare with
[the saved values](../experiments/issue-83-surface-losses.txt). The script
renders the first 900 samples of [ˈa] at 16 kHz with seed 1 and 1 cm
FDTD cells. It varies one field at a time and divides the RMS of the
sample-by-sample difference between the extremes by the default RMS.

| Field    | 3D FDTD | 2D FDTD | Waveguide |
| -------- | ------: | ------: | --------: |
| Moisture |   5.90% |   1.28% |     1.92% |
| Tongue   |  11.35% |   1.89% |     2.63% |
| Palate   |   3.00% |   1.89% |     2.63% |
| Teeth    |   1.89% |   0.06% |     0.27% |
| Lips     |   1.47% |   0.04% |     0.24% |

These values show sensitivity on one short signal. They do not measure
perceived realism or establish which settings sound best. Run
`node --test tests/surface-losses.test.js` for the geometry, damping,
serialization and sample checks. With a built [Wasm engine](RUST-ENGINE.md)
the same test compares the three JavaScript outputs to Rust. The WebGPU
device comparison in `tests/fdtd-gpu.test.js` requires an adapter.
