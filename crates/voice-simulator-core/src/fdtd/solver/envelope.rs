//! Cross sections of the vocal tract, nose and pouches on the 3D grid.
use super::{GridModel, CELL_AIR};
use crate::math::abs;
use alloc::collections::BTreeMap;
use alloc::vec;
use alloc::vec::Vec;

/// Cells of every tube (tract, nose, pouches) sorted by arc
/// (`tubeMembers`; the sort is stable, as `Array.prototype.sort`).
fn tube_members(grid: &GridModel) -> Vec<Vec<usize>> {
    let mut tubes: BTreeMap<i32, Vec<usize>> = BTreeMap::new();
    for (index, &kind) in grid.kind.iter().enumerate() {
        if kind != CELL_AIR {
            tubes.entry(grid.tube[index]).or_default().push(index);
        }
    }
    tubes
        .into_values()
        .map(|mut members| {
            // `(a, b) => arc[a] - arc[b]`: -0 and 0 are equal there.
            members.sort_by(|&a, &b| {
                grid.arc[a]
                    .partial_cmp(&grid.arc[b])
                    .unwrap_or(core::cmp::Ordering::Equal)
            });
            members
        })
        .collect()
}

/// `envelopeAreas`: cross-section of the envelope at each tube cell.
pub(super) fn envelope_areas(grid: &GridModel, dx: f64) -> Vec<f64> {
    let arc = &grid.arc;
    let mut areas = vec![dx * dx; grid.kind.len()];
    let reach = 2.0 * dx;
    for sorted in tube_members(grid) {
        for &index in &sorted {
            areas[index] = 0.0;
        }
        let mut low = 0;
        for &index in &sorted {
            let here = arc[index];
            while arc[sorted[low]] < here - reach {
                low += 1;
            }
            for &other in &sorted[low..] {
                if arc[other] > here + reach {
                    break;
                }
                let weight = 1.0 - abs(arc[other] - here) / reach;
                areas[index] += (weight * dx * dx) / 2.0;
            }
        }
    }
    areas
}
