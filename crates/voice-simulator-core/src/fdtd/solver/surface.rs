//! Wall contact of partial voxels. See Fdtd3d#updateSurface in fdtd3d.js.
use super::{Fdtd3d, CELL_TRACT};
use crate::math::min;

impl Fdtd3d {
    pub(super) fn update_surface(&mut self) {
        let Some(materials) = &self.model.surface_loss else {
            return;
        };
        let contact = &mut self.surface_contact;
        let tract = &self.tube_cells[CELL_TRACT as usize];
        for &i in tract {
            contact[i] = 6.0 * self.fill[i];
        }
        for &link in &self.tube_links {
            let a = self.grid.link_a[link] as usize;
            let b = self.grid.link_b[link] as usize;
            if self.solid[a] || self.solid[b] || self.shut[link] {
                continue;
            }
            let shared = min(self.fill[a], self.fill[b]);
            if self.cell_kind[a] == CELL_TRACT {
                contact[a] -= shared;
            }
            if self.cell_kind[b] == CELL_TRACT {
                contact[b] -= shared;
            }
        }
        for &i in tract {
            let weight = (contact[i] / self.fill[i]).clamp(0.0, 1.0);
            contact[i] = 1.0 + weight * (materials[i] - 1.0);
        }
    }
}
