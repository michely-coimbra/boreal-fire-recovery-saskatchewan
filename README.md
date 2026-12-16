# Boreal Forest Recovery After Wildfire in Northern Saskatchewan

**How long does it take boreal forest to regain its greenness after a large wildfire?**

I used 25 years of MODIS satellite data in Google Earth Engine to follow vegetation greenness (NDVI) before and after every large wildfire (100 km² or more) that burned in northern Saskatchewan from 2003 to 2020.

*Course project, GIS 512: Introduction to Environmental Remote Sensing, NC State University · Michely Coimbra*

![Recovery curve](images/recovery_curve.png)

## Key findings

- **The biggest drop comes the year after the fire.** Greenness fell to about **76%** of its pre-fire level in year 1. The fire year itself shows a smaller drop because annual maximum NDVI often records the growing-season peak before a mid-summer fire.
- **Recovery is fast at first, then slows.** NDVI reached about 89% of the pre-fire level by year 4 and 95% by year 7.
- **Greenness returns to the pre-fire level after about 10 years** and keeps rising, peaking at about **106%** around year 17. A likely explanation is that fast-growing deciduous trees and shrubs, such as aspen, birch, and willow, replace conifers early in post-fire succession and look greener to the satellite.
- **The result holds across forest types.** Using only closed forest (mostly the southern part of the study area) gave the same pattern, with recovery at about 12–13 years and a smaller overshoot ([chart](images/recovery_curve_southern_forest_only.png)).

**Important caveat:** a return to pre-fire *greenness* is not the same as a recovered *forest*. Shrubs and young deciduous stands can match the NDVI of a mature conifer canopy long before the forest's structure and species mix return.

## Study area and fires

![Fire map](images/fire_map.png)

The study area is the boreal northern part of Saskatchewan (north of 54°N), where large fires burned about 58,000 km² between 2003 and 2020. Colors show the year each area burned. Dark green is forest that did not burn in a large fire.

## Data

| Data | Source | Earth Engine ID |
|---|---|---|
| Vegetation greenness (NDVI), 16-day, 250 m | MODIS Terra | `MODIS/061/MOD13Q1` |
| Fire perimeters | GlobFire (JRC) | `JRC/GWIS/GlobFire/v2/FinalPerimeters` |
| Land cover, 500 m | MODIS | `MODIS/061/MCD12Q1` |
| Boundary | FAO GAUL level 1 | `FAO/GAUL/2015/level1` |

## Methods

1. **Fires:** selected GlobFire perimeters of 100 km² or more that burned in 2003–2020 inside the study area, and converted them to a raster of burn year.
2. **Forest mask:** kept only pixels that were forest in 2003, before the fires (MODIS IGBP classes 1–5, plus class 8, "woody savannas," which covers much of the open northern boreal forest).
3. **Greenness:** built an annual maximum NDVI image (peak growing season) for every year from 2000 to 2024.
4. **Sampling:** for each year, averaged forest NDVI inside the fires of each burn year, using a single grouped reduction per year (sampled at 500 m to match the land cover data).
5. **Baseline:** divided each burn-year group by its mean NDVI in the 3 years before the fire, so every group starts at 1.0.
6. **Recovery curve:** averaged the groups by years since fire.

Because the calculation is too heavy for the interactive Code Editor, the results are saved with a batch export and then charted from the saved table.

## Limitations

- Fires are grouped by burn year, not analyzed one by one. Where fires overlap, a pixel is assigned to one fire only.
- Late points on the curve (after about year 17) come from only a few early fires (2003–2005) and are less reliable.
- NDVI saturates in dense vegetation and cannot separate shrubs from trees.
- MODIS land cover (500 m) is coarse, so some burned non-forest may be included.

## Run it yourself

Open [`boreal_fire_recovery_saskatchewan.js`](boreal_fire_recovery_saskatchewan.js) in the [Earth Engine Code Editor](https://code.earthengine.google.com/) and follow the steps in section 8 of the script: set your Cloud project ID, run the exports from the Tasks tab, then set `SHOW_CHART = true`.

## Tools

Google Earth Engine (JavaScript API) · MODIS · GlobFire
