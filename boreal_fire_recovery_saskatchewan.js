// =====================================================================
// Boreal Forest Recovery After Wildfire, Northern Saskatchewan
// Author: Michely Coimbra
// Course project: GIS 512: Introduction to Environmental Remote Sensing, NC State University
// =====================================================================
//
// QUESTION
// How does greenness in boreal forest change in the years after a large
// wildfire, and how long does it take to return to pre-fire levels?
//
// HYPOTHESIS
// NDVI should drop sharply in the fire year, recover quickly at first as
// grasses and shrubs return, and then recover more slowly as the tree
// canopy re-establishes. Because boreal forests grow slowly (cold climate,
// short growing season), NDVI may still be below the pre-fire level at
// the end of the record.
//
// DATASETS
// - Vegetation: MODIS Terra NDVI, 16-day, 250 m (MODIS/061/MOD13Q1)
// - Fires:      GlobFire final perimeters (JRC/GWIS/GlobFire/v2/FinalPerimeters)
// - Forest:     MODIS land cover, yearly, 500 m (MODIS/061/MCD12Q1)
// - Boundary:   FAO GAUL level 1 (Saskatchewan, Canada)
//
// METHOD (summary)
// 1. Keep fires of 100 km² or more that burned 2003-2020.
// 2. Keep only pixels that were forest in 2003, before the fires.
// 3. Build annual maximum NDVI (peak growing season) for 2000-2024.
// 4. For every year, average NDVI inside the fires of each fire year.
// 5. Divide by the mean NDVI of the 3 years before the fire, so every
//    fire-year group starts from a baseline of 1.0.
// 6. Average across fire years by "years since fire" -> recovery curve.
//
// NOTE: fires are grouped by the year they burned (all fires from 2010
// form one group, etc.). Where fires overlap, a pixel is assigned to the
// first fire in the collection.
// =====================================================================


// ---------------------------------------------------------------------
// 0. Settings
// ---------------------------------------------------------------------
var MIN_FIRE_KM2   = 100;   // smallest fire included (km²)
var FIRE_START     = 2003;  // first fire year (leaves 3 pre-fire years from 2000)
var FIRE_END       = 2020;  // last fire year (leaves 4+ post-fire years)
var BASELINE_YEARS = 3;     // pre-fire years averaged for the baseline
var NO_DATA        = -9999; // placeholder when a group has no value; removed later
// MODIS labels much of the open northern boreal forest as class 8,
// "woody savannas" (30-60% tree cover). Set to true to count it as forest.
var INCLUDE_WOODY_SAVANNA = true;


// ---------------------------------------------------------------------
// 1. Study area: boreal (northern) Saskatchewan
// ---------------------------------------------------------------------
var tb_gaul1 = ee.FeatureCollection('FAO/GAUL/2015/level1');
var tb_sask_full = tb_gaul1.filter(ee.Filter.eq('ADM1_NAME', 'Saskatchewan'));

// Restrict to the northern, boreal part of the province
var northern_box = ee.Geometry.Rectangle([-110, 54, -101.5, 60]);
var tb_sask = ee.FeatureCollection(
  ee.Feature(tb_sask_full.geometry().intersection(northern_box, 1000))
);
var geom_sask = tb_sask.geometry().bounds();

Map.centerObject(tb_sask, 5);
// Outline only, so the basemap stays visible
Map.addLayer(ee.Image().paint(tb_sask, 0, 2), {palette: ['black']}, 'Study area: northern Saskatchewan');
print('Study area (km²):', tb_sask.geometry().area().divide(1e6));


// ---------------------------------------------------------------------
// 2. Annual maximum NDVI, 2000-2024
// ---------------------------------------------------------------------
var ic_modis_ndvi = ee.ImageCollection('MODIS/061/MOD13Q1')
  .filterDate('2000-01-01', '2025-01-01')
  .filterBounds(geom_sask)
  .select('NDVI');

var sq_years = ee.List.sequence(2000, 2024);

// Peak growing-season NDVI for each year, scaled to -1..1
var AnnualMaxNDVI = function(year){
  var ic_this_year = ic_modis_ndvi.filter(ee.Filter.calendarRange(year, year, 'year'));
  return ic_this_year.max()
    .multiply(0.0001)
    .rename('NDVI')
    .set('year', year);
};

var ic_annual_ndvi = ee.ImageCollection(sq_years.map(AnnualMaxNDVI));
print('Annual NDVI images:', ic_annual_ndvi.size());


// ---------------------------------------------------------------------
// 3. Forest mask (land cover in 2003, before the fires)
// ---------------------------------------------------------------------
var im_landcover_2003 = ee.ImageCollection('MODIS/061/MCD12Q1')
  .filter(ee.Filter.calendarRange(2003, 2003, 'year'))
  .first()
  .select('LC_Type1');

// IGBP classes 1-5 are forest: evergreen needleleaf, evergreen broadleaf,
// deciduous needleleaf, deciduous broadleaf, and mixed forest.
// Class 8 (woody savannas) is added if INCLUDE_WOODY_SAVANNA is true.
var im_forest_mask = im_landcover_2003.gte(1).and(im_landcover_2003.lte(5));
if (INCLUDE_WOODY_SAVANNA) {
  im_forest_mask = im_forest_mask.or(im_landcover_2003.eq(8));
}

Map.addLayer(im_forest_mask.selfMask().clip(tb_sask),
  {palette: ['darkgreen']}, 'Forest in 2003');

var forest_area = im_forest_mask.multiply(ee.Image.pixelArea()).reduceRegion({
  reducer: ee.Reducer.sum(),
  geometry: tb_sask,
  scale: 500,
  maxPixels: 1e10,
  bestEffort: true
});
print('Forest area in study area (km²):',
  ee.Number(forest_area.get('LC_Type1')).divide(1e6));


// ---------------------------------------------------------------------
// 4. Fires from GlobFire
// ---------------------------------------------------------------------
var fc_globfire = ee.FeatureCollection('JRC/GWIS/GlobFire/v2/FinalPerimeters');

var fc_fires = fc_globfire
  .filterBounds(tb_sask)
  // IDate (ignition date) is stored in milliseconds
  .filter(ee.Filter.gte('IDate', ee.Date.fromYMD(FIRE_START, 1, 1).millis()))
  .filter(ee.Filter.lt('IDate', ee.Date.fromYMD(FIRE_END + 1, 1, 1).millis()))
  .map(function(feature){
    var year = ee.Date(feature.get('IDate')).get('year');
    var area = feature.geometry().area();  // m²
    return feature.set('fire_year', year).set('area_m2', area);
  })
  .filter(ee.Filter.gte('area_m2', MIN_FIRE_KM2 * 1e6))
  // A few GlobFire records have broken, globe-sized geometries
  // (they made the total burned area "Infinity"), so drop anything
  // larger than 100,000 km².
  .filter(ee.Filter.lt('area_m2', 1e11));

print('Fires >= ' + MIN_FIRE_KM2 + ' km², ' + FIRE_START + '-' + FIRE_END + ':',
  fc_fires.size());
print('Total burned area (km²):',
  ee.Number(fc_fires.aggregate_sum('area_m2')).divide(1e6));

// Burn the perimeters into a raster: pixel value = year it burned
var im_fire_year = fc_fires.reduceToImage({
  properties: ['fire_year'],
  reducer: ee.Reducer.first()
}).rename('fire_year');

// Clipped to the study area, because only burned area inside it is analyzed
Map.addLayer(im_fire_year.clip(tb_sask),
  {min: FIRE_START, max: FIRE_END, palette: ['yellow', 'orange', 'red', 'darkred']},
  'Fire year (' + FIRE_START + '-' + FIRE_END + ')');
Map.addLayer(fc_fires.style({color: 'black', fillColor: '00000000', width: 1}),
  {}, 'Fire perimeters', false);

// Legend
var legend = ui.Panel({style: {position: 'bottom-left', padding: '8px 12px'}});
legend.add(ui.Label('Fire year', {fontWeight: 'bold', margin: '0 0 4px 0'}));
var legend_items = [
  ['ffff00', FIRE_START + ''], ['ffa500', '~2009'], ['ff0000', '~2014'], ['8b0000', FIRE_END + '']
];
legend_items.forEach(function(item){
  legend.add(ui.Panel([
    ui.Label('', {backgroundColor: '#' + item[0], padding: '8px', margin: '0 6px 4px 0'}),
    ui.Label(item[1], {margin: '0 0 4px 0'})
  ], ui.Panel.Layout.Flow('horizontal')));
});
legend.add(ui.Panel([
  ui.Label('', {backgroundColor: '#006400', padding: '8px', margin: '0 6px 0 0'}),
  ui.Label('Forest in 2003 (unburned)', {margin: '0'})
], ui.Panel.Layout.Flow('horizontal')));
Map.add(legend);


// ---------------------------------------------------------------------
// 5. Mean forest NDVI inside each fire-year group, for every year
// ---------------------------------------------------------------------
var ic_annual_ndvi_forest = ic_annual_ndvi.map(function(image){
  return image.updateMask(im_forest_mask).copyProperties(image, ['year']);
});

// One grouped reduceRegion per year (25 in total) instead of thousands
// of separate polygon reductions.
var fc_fire_samples = ee.FeatureCollection(sq_years.map(function(y){
  y = ee.Number(y);
  var im_year = ic_annual_ndvi_forest
    .filter(ee.Filter.eq('year', y))
    .first()
    .addBands(im_fire_year);  // band 0 = NDVI, band 1 = fire_year

  var stats = im_year.reduceRegion({
    reducer: ee.Reducer.mean().group({groupField: 1, groupName: 'fire_year'}),
    geometry: tb_sask.geometry(),
    scale: 500,   // matches the 500 m forest mask; 4x faster than 250 m
    maxPixels: 1e10,
    bestEffort: true,
    tileScale: 16
  });

  var groups = ee.List(stats.get('groups'));
  return ee.FeatureCollection(groups.map(function(item){
    item = ee.Dictionary(item);
    var fire_year = ee.Number(item.get('fire_year'));
    return ee.Feature(null, {
      fire_year: fire_year,
      sample_year: y,
      years_since_fire: y.subtract(fire_year),
      mean_ndvi: item.get('mean', NO_DATA)   // NO_DATA if the group has no valid pixels
    });
  }));
})).flatten()
  .filter(ee.Filter.gt('mean_ndvi', NO_DATA));

// No print() here on purpose: every print re-runs this heavy step, and
// the Code Editor stops anything that takes more than ~5 minutes.

// DIAGNOSTIC (only if the export fails): set DEBUG to true to print the
// raw grouped result for one year at a coarse 5 km scale. It runs in
// seconds and shows exactly which keys Earth Engine returns.
var DEBUG = false;
if (DEBUG) {
  var im_debug = ic_annual_ndvi_forest
    .filter(ee.Filter.eq('year', 2015)).first()
    .addBands(im_fire_year);
  print('DEBUG: bands', im_debug.bandNames());
  print('DEBUG: grouped result for 2015', im_debug.reduceRegion({
    reducer: ee.Reducer.mean().group({groupField: 1, groupName: 'fire_year'}),
    geometry: tb_sask.geometry(),
    scale: 5000,
    maxPixels: 1e10,
    bestEffort: true
  }));
}


// ---------------------------------------------------------------------
// 6. Normalize each fire-year group to its pre-fire baseline
// ---------------------------------------------------------------------
// Baseline = mean NDVI in the 3 years before the fire
var fc_prefire = fc_fire_samples.filter(ee.Filter.and(
  ee.Filter.gte('years_since_fire', -BASELINE_YEARS),
  ee.Filter.lt('years_since_fire', 0)
));

var baseline_groups = fc_prefire.reduceColumns({
  reducer: ee.Reducer.mean().group({groupField: 1, groupName: 'fire_year'}),
  selectors: ['mean_ndvi', 'fire_year']
}).get('groups');

var fc_baselines = ee.FeatureCollection(ee.List(baseline_groups).map(function(item){
  item = ee.Dictionary(item);
  return ee.Feature(null, {
    fire_year: item.get('fire_year'),
    baseline_ndvi: item.get('mean', NO_DATA)
  });
})).filter(ee.Filter.gt('baseline_ndvi', NO_DATA));

// Attach each group's baseline to its samples
var joined = ee.Join.saveFirst('baseline_feature').apply({
  primary: fc_fire_samples,
  secondary: fc_baselines,
  condition: ee.Filter.equals({leftField: 'fire_year', rightField: 'fire_year'})
});

// Relative NDVI: 1.0 = same as before the fire
var fc_normalized = ee.FeatureCollection(joined).map(function(feature){
  var baseline = ee.Feature(feature.get('baseline_feature')).get('baseline_ndvi');
  var rel = ee.Number(feature.get('mean_ndvi')).divide(ee.Number(baseline));
  return ee.Feature(null, {
    fire_year: feature.get('fire_year'),
    years_since_fire: feature.get('years_since_fire'),
    relative_ndvi: rel
  });
});


// ---------------------------------------------------------------------
// 7. Recovery curve
// ---------------------------------------------------------------------
// Average across fire years for each "years since fire" value.
// Note: later years have fewer fires behind them (a 2020 fire has only
// 4 post-fire years), so the end of the curve is less certain.
var curve_groups = fc_normalized
  .filter(ee.Filter.gte('years_since_fire', -BASELINE_YEARS))
  .reduceColumns({
    reducer: ee.Reducer.mean().group({groupField: 1, groupName: 'years_since_fire'}),
    selectors: ['relative_ndvi', 'years_since_fire']
  }).get('groups');

var fc_recovery_curve = ee.FeatureCollection(ee.List(curve_groups).map(function(item){
  item = ee.Dictionary(item);
  return ee.Feature(null, {
    years_since_fire: item.get('years_since_fire'),
    mean_relative_ndvi: item.get('mean', NO_DATA)
  });
})).filter(ee.Filter.gt('mean_relative_ndvi', NO_DATA))
  .sort('years_since_fire');

// ---------------------------------------------------------------------
// 8. Save the results (runs in the background, no time limit)
// ---------------------------------------------------------------------
// STEP 1: Replace YOUR-PROJECT with your Cloud project ID (shown at the
//         top of the Assets tab), run the script, then open the Tasks
//         tab and click RUN next to both exports. They can take 10-30
//         minutes.
// STEP 2: When the asset export shows a check mark, change SHOW_CHART
//         below to true and run the script again.

// New name, so it doesn't clash with the first version you already saved
var ASSET_ID = 'projects/gee-codes-517920/assets/saskatchewan_fire_recovery_curve_v2';

// Assets need a geometry on every row, so give each row a placeholder
// point in the study area (the location itself is not used).
var fc_curve_for_asset = fc_recovery_curve.map(function(feature){
  return feature.setGeometry(ee.Geometry.Point([-105.5, 57]));
});

Export.table.toAsset({
  collection: fc_curve_for_asset,
  description: 'saskatchewan_fire_recovery_curve_asset',
  assetId: ASSET_ID
});

// A CSV copy in your Google Drive, for the GitHub repository
Export.table.toDrive({
  collection: fc_recovery_curve,
  description: 'saskatchewan_fire_recovery_curve_csv',
  fileFormat: 'CSV'
});


// ---------------------------------------------------------------------
// 9. Chart from the saved results (fast)
// ---------------------------------------------------------------------
var SHOW_CHART = false;  // set to true after the asset export finishes

if (SHOW_CHART) {
  var fc_saved_curve = ee.FeatureCollection(ASSET_ID).sort('years_since_fire');
  print('Recovery curve table:', fc_saved_curve);

  var recovery_chart = ui.Chart.feature.byFeature(
      fc_saved_curve, 'years_since_fire', ['mean_relative_ndvi'])
    .setChartType('LineChart')
    .setOptions({
      title: 'Boreal forest recovery after fire, northern Saskatchewan (fires ' +
             FIRE_START + '-' + FIRE_END + ', >= ' + MIN_FIRE_KM2 + ' km²)',
      hAxis: {title: 'Years since fire (0 = fire year)'},
      vAxis: {title: 'NDVI relative to pre-fire baseline (1.0 = pre-fire)',
              viewWindow: {min: 0.5, max: 1.1}},
      pointSize: 5,
      lineWidth: 2,
      colors: ['darkgreen'],
      legend: {position: 'none'}
    });
  print(recovery_chart);
}


// =====================================================================
// FINDINGS (forest mask = IGBP classes 1-5 + 8, sampled at 500 m)
// =====================================================================
// - Greenness dropped most in the year AFTER the fire (to ~76% of the
//   pre-fire level), not the fire year itself. Annual maximum NDVI often
//   records the growing-season peak before a mid-summer fire.
// - Recovery was fast at first and then slowed: ~89% of pre-fire NDVI by
//   year 4, ~95% by year 7, and a full return by about year 10.
// - NDVI kept rising above the baseline, peaking at ~106% around year 17,
//   possibly because fast-growing deciduous trees and shrubs (aspen,
//   birch, willow) replace conifers early in post-fire succession.
// - Points after year 17 come from only a few early fire years (2003-2005)
//   and should be read with caution.
// - Using forest classes 1-5 only (mostly the southern study area) gave
//   the same shape, with recovery at ~12-13 years and a smaller overshoot.
//
// A return to pre-fire NDVI does not mean the forest has fully recovered:
// canopy structure and species composition can take decades longer.
