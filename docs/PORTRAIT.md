# Portraits and airway views

## Fit a face

1. In **Talking character**, choose **Fit a portrait…** and select a JPEG, PNG or WebP file of at most 16 MB. Use an upright, evenly lit front view, with one face centred in the frame and relaxed lips. Leave both cheeks and the chin visible.
2. Check the eight circles on the image. Drag them to the eye centres, base of the nose, lip corners, outer edges of the cheeks and tip of the chin. Left and right follow the image. You can tab to each marker and use the arrow keys, holding Shift for ten pixels at a time. **Reset markers** restores the original estimate.
3. Review the four estimated proportions and select **Apply face and proportions**. This replaces the character with a textured, animated face. It changes four numbers in the current head and preserves the other settings, including pitch and vocal tract length. Speak again to hear the changes.
4. Open **Face and airway proportions** to adjust the estimates, lip thickness, tongue size, oral and pharyngeal widths, nasal size or tract length. The full head editor has more controls. The same settings drive the acoustic model and the live anatomical view. The talking character uses a separate surface with jaw and lip morph targets. The speech solver uses its own head field and airway geometry.
5. **Remove photo** clears the photo and returns to the procedural character. Your numeric voice settings remain. Export the voice before fitting if you want to restore those earlier numbers.

The image stays in the current page's memory. The app does not upload it or store it in the voice file. **Demo face** switches the visible character while keeping the photo available for correction. Remove the photo or reload to discard it.

## Fit a neutral airway

Open **Fit an airway scan** and choose **Try Dresden MRI** or **Open STL…**. The included schwa is the [CC0 inner surface from the Dresden Vocal Tract Dataset](../tests/fixtures/dvtd/manifest.json). A local scan needs the same orientation (+Z up), millimetres and exactly two open ends at the glottis and lips. Use a binary STL of at most 60,000 triangles. A worker checks the dimensions and limits the voxel grid and triangle work before tracing the centre line. **Cancel** stops that worker.

The solid line shows the measured area along the tract. The dashed line shows the proposed neutral model. Check the root mean square difference in cm² before applying. The fit first matches length within the editor limits, then adjusts pharynx, oral and mouth width. It interpolates the simulated area at each measured position. The mouth and oral widths both affect the lip opening, so the fit revisits the three widths until the improvement is below 0.0000001 cm² or ten passes have run. Lip thickness affects neutral length, so the length slider can differ from the scan measurement. **Apply four tract settings** keeps the other controls and the moving articulators. This projection loses local detail. The original triangles are never used as a moving boundary. **Clear scan** discards the preview.

To compare fits, open the app with `?seed=preview` at 760 × 1000 and select **Try Dresden MRI**. The [previous fit](screenshots/issue-83/scan-before.png) rounded each position to the closest model section and searched a fixed grid. The [updated view](screenshots/issue-83/scan.png) interpolates the model at each scan position, including when measuring the initial error. The large peak near the glottis still falls outside the four controls' range.

![Area profiles of the Dresden scan and the proposed settings](screenshots/issue-83/scan.png)

### Checking the acoustic fit

Run `node experiments/issue-83-scan.mjs`. For each Dresden subject, only the
neutral [ə] surface sets the four controls. Compare the first three tube
resonances with the [Dresden finite-element peaks](../tests/fixtures/dvtd/manifest.json)
at 345 m/s. The script uses a neutral tract for [ə] and the centre of each
planned [a] and [i] for two further comparisons. Each cell gives the mean
absolute percentage error over the three peaks, rounded to whole Hz before
scoring. No reference peaks enter the fit.

| Subject and vowel | Default head | Previous width grid | Continuous fit |
| ----------------- | -----------: | ------------------: | -------------: |
| 1 [ə]             |       43.17% |              31.58% |         31.40% |
| 1 [a]             |       44.96% |              24.97% |         24.95% |
| 1 [i]             |       49.49% |              27.37% |         27.33% |
| 2 [ə]             |       15.03% |              14.14% |         13.63% |
| 2 [a]             |       17.71% |              17.41% |         17.34% |
| 2 [i]             |       24.30% |              22.38% |         22.40% |

For the previous grid, use the same script with `viewer/airway.js` from
`2aa4283b`. Both scans reached the maximum pharynx width. The continuous
fit reduced neutral area error from 3.269 to 3.063 cm² for subject 1 and
1.505 to 1.292 cm² for subject 2. Its subject 2 [i] peak error increased
by 0.02 percentage points versus the grid. The project's tract template
also uses Dresden data. These comparisons check the projection on two
known speakers. They cannot establish accuracy for a new individual or
perceived similarity.

## Inspect the simulation

Drag to orbit and pinch or scroll to zoom. **Head** restores the overview. **Cross section** looks through the centre of the vocal tract with one half clipped away. **Airways** isolates the oral and nasal tubes. **Articulators** hides the tubes so that the tongue, teeth, lips and palates remain visible. Play speech to watch the movement. Pressure colours depend on the active solver and field settings. Changing the view leaves the audio unchanged.

When WebGL2 initialization fails or the browser reports a software rasterizer, the viewer draws triangles into a Canvas 2D image buffer on the CPU. It uses the same camera, morph targets, portrait mapping and clipping plane. To leave time for speech and input it draws at most 24 frames per second, at most 480 pixels on the long side, with up to 24,000 pressure points. It omits wireframes, enclosure outlines and advanced model materials. It uses the first material on each mesh and only canvas-backed textures. Very large models can still slow the interface. This fallback is independent of audio engine and solver selection.

## Model files

**Load model…** reads a self-contained GLB, glTF or VRM locally. **Model from URL** makes a network request only when you press **Load URL**. Use a trusted HTTPS server that permits browser cross-origin access, a self-contained file up to 64 MB and a model you have permission to use. Use a direct URL without redirects. Requests omit credentials and the referrer. The server can observe the request. A model cannot automatically fetch additional HTTP resources. Embed buffers and textures in the file.

Imported meshes use the existing rig bindings for speech. Their geometry is visual. They do not provide acoustic boundary conditions or replace the airway mesh. Applying a portrait switches back to the built-in rig.

## How the estimates work

The detector downsamples to at most 192 pixels along the long edge. An integral image makes local luminance comparisons independent of patch size. A search scores two similarly dark eye regions and a horizontal lip region at several candidate eye spacings. Constrained local contrast searches refine the nose base, mouth corners, cheek boundaries and chin. A weak response triggers a warning. This heuristic can miss a face or select background features, particularly with glasses, facial hair, shadows, a tilted pose or a tight crop. Check the markers even if no warning appears.

The following ratios are design choices for the fictional base head. The distance between the two eye centres along the horizontal axis is D. The estimates are rounded to hundredths and clamped to the existing head parameter ranges.

| Parameter    | Measurement divided by reference   |
| ------------ | ---------------------------------- |
| `headWidth`  | Cheek span / (2.32 × D)            |
| `headHeight` | Eye line to chin / (1.70 × D)      |
| `mouthWidth` | Lip corner span / (0.80 × D)       |
| `noseLength` | Eye line to nose base / (0.65 × D) |

A single front view cannot determine physical scale, depth, the internal cavities, vocal folds or a person's voice. The ratios are starting points. Mouth width changes the lip opening and nose length affects the nasal tract. Head width and height also affect the outer boundary in 3D. The effect on speech depends on the utterance and solver. For a closer voice match use the recording tools and review the resulting head parameters.

The portrait texture uses at most 1024 pixels on its long edge. The projection interpolates between the eyes, nose base, lip line and chin in the rest pose. It fades to a sampled cheek colour near the outside of the face. The same texture coordinates then follow the head and lips during speech. Hair and the back of the head are procedural. The result is an approximation, especially when viewed from the side.

## Checks

Run `node --test tests/universal-app-{portrait,raster,character,model-download,airway}.test.js` in Bash. Synthetic light and dark test patterns check eye centres, nose base and lip corners to within four pixels. Other checks cover a blank frame, crossed markers, projection anchors, mouth width changing synthesized vowel samples, depth ordering, clipping and texture coordinates. They do not measure accuracy on real photographs, perceived likeness or speech quality.

After installing the app dependencies, run `node experiments/issue-83-portrait.mjs`. It renders the procedural mesh on the CPU at 360 × 360, checks that opening the jaw changes pixels and checks that widening the head increases its visible area.
