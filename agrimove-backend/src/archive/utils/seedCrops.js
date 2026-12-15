'use strict';

/**
 * Crop Seed Script
 *
 * Inserts a standard set of common Indian agricultural crops into MongoDB.
 * Safe to run multiple times — uses upsert on crop name (unique field).
 *
 * Usage:
 *   node src/utils/seedCrops.js
 *
 * Reads MONGODB_URI from .env (same as the running server).
 */

const path    = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });

const mongoose = require('mongoose');
const Crop     = require('../modules/crops/crop.model');

const CROPS = [
  // ── Grains ───────────────────────────────────────────────────────────────
  { name: 'Wheat',          category: 'GRAIN',     perishabilityLevel: 'LOW',      shelfLifeHours: 8760, requiresRefrigeration: false, isActive: true, description: 'Common wheat grain for flour milling.' },
  { name: 'Rice (Paddy)',   category: 'GRAIN',     perishabilityLevel: 'LOW',      shelfLifeHours: 8760, requiresRefrigeration: false, isActive: true, description: 'Raw paddy rice.' },
  { name: 'Maize (Corn)',   category: 'GRAIN',     perishabilityLevel: 'LOW',      shelfLifeHours: 4320, requiresRefrigeration: false, isActive: true, description: 'Maize/corn grain.' },
  { name: 'Sorghum (Jowar)',category: 'GRAIN',     perishabilityLevel: 'LOW',      shelfLifeHours: 8760, requiresRefrigeration: false, isActive: true, description: 'Sorghum grain.' },
  { name: 'Bajra (Millet)', category: 'GRAIN',     perishabilityLevel: 'LOW',      shelfLifeHours: 8760, requiresRefrigeration: false, isActive: true, description: 'Pearl millet grain.' },

  // ── Pulses ────────────────────────────────────────────────────────────────
  { name: 'Toor Dal',       category: 'PULSE',     perishabilityLevel: 'LOW',      shelfLifeHours: 8760, requiresRefrigeration: false, isActive: true, description: 'Pigeon pea / arhar dal.' },
  { name: 'Chana (Chickpea)',category: 'PULSE',    perishabilityLevel: 'LOW',      shelfLifeHours: 8760, requiresRefrigeration: false, isActive: true, description: 'Bengal gram / chickpea.' },
  { name: 'Moong Dal',      category: 'PULSE',     perishabilityLevel: 'LOW',      shelfLifeHours: 8760, requiresRefrigeration: false, isActive: true, description: 'Green moong lentils.' },
  { name: 'Masoor Dal',     category: 'PULSE',     perishabilityLevel: 'LOW',      shelfLifeHours: 8760, requiresRefrigeration: false, isActive: true, description: 'Red lentils.' },

  // ── Vegetables ────────────────────────────────────────────────────────────
  { name: 'Tomato',         category: 'VEGETABLE', perishabilityLevel: 'MEDIUM',   shelfLifeHours: 72,   requiresRefrigeration: false, isActive: true, description: 'Fresh tomatoes.' },
  { name: 'Onion',          category: 'VEGETABLE', perishabilityLevel: 'LOW',      shelfLifeHours: 720,  requiresRefrigeration: false, isActive: true, description: 'Red/white onions.' },
  { name: 'Potato',         category: 'VEGETABLE', perishabilityLevel: 'LOW',      shelfLifeHours: 1440, requiresRefrigeration: false, isActive: true, description: 'Fresh potatoes.' },
  { name: 'Cauliflower',    category: 'VEGETABLE', perishabilityLevel: 'HIGH',     shelfLifeHours: 48,   requiresRefrigeration: false, isActive: true, description: 'Fresh cauliflower heads.' },
  { name: 'Cabbage',        category: 'VEGETABLE', perishabilityLevel: 'HIGH',     shelfLifeHours: 48,   requiresRefrigeration: false, isActive: true, description: 'Fresh cabbage.' },
  { name: 'Brinjal (Eggplant)',category: 'VEGETABLE', perishabilityLevel: 'MEDIUM',shelfLifeHours: 72,  requiresRefrigeration: false, isActive: true, description: 'Brinjal / eggplant.' },
  { name: 'Lady Finger (Okra)', category: 'VEGETABLE', perishabilityLevel: 'HIGH', shelfLifeHours: 24,  requiresRefrigeration: false, isActive: true, description: 'Bhindi / okra.' },
  { name: 'Green Peas',     category: 'VEGETABLE', perishabilityLevel: 'HIGH',     shelfLifeHours: 36,   requiresRefrigeration: true,  isActive: true, description: 'Fresh green peas.' },
  { name: 'Spinach',        category: 'VEGETABLE', perishabilityLevel: 'HIGH',     shelfLifeHours: 24,   requiresRefrigeration: false, isActive: true, description: 'Fresh spinach leaves.' },
  { name: 'Carrot',         category: 'VEGETABLE', perishabilityLevel: 'MEDIUM',   shelfLifeHours: 96,   requiresRefrigeration: false, isActive: true, description: 'Fresh carrots.' },

  // ── Fruits ────────────────────────────────────────────────────────────────
  { name: 'Mango',          category: 'FRUIT',     perishabilityLevel: 'HIGH',     shelfLifeHours: 72,   requiresRefrigeration: false, isActive: true, description: 'Alphonso / Kesar / Dasheri mangoes.' },
  { name: 'Banana',         category: 'FRUIT',     perishabilityLevel: 'HIGH',     shelfLifeHours: 48,   requiresRefrigeration: false, isActive: true, description: 'Fresh bananas.' },
  { name: 'Grapes',         category: 'FRUIT',     perishabilityLevel: 'HIGH',     shelfLifeHours: 48,   requiresRefrigeration: true,  isActive: true, description: 'Green/black grapes.' },
  { name: 'Pomegranate',    category: 'FRUIT',     perishabilityLevel: 'MEDIUM',   shelfLifeHours: 120,  requiresRefrigeration: false, isActive: true, description: 'Fresh pomegranates.' },
  { name: 'Watermelon',     category: 'FRUIT',     perishabilityLevel: 'MEDIUM',   shelfLifeHours: 96,   requiresRefrigeration: false, isActive: true, description: 'Fresh watermelons.' },
  { name: 'Apple',          category: 'FRUIT',     perishabilityLevel: 'MEDIUM',   shelfLifeHours: 168,  requiresRefrigeration: false, isActive: true, description: 'Himachal/Kashmir apples.' },
  { name: 'Orange',         category: 'FRUIT',     perishabilityLevel: 'MEDIUM',   shelfLifeHours: 120,  requiresRefrigeration: false, isActive: true, description: 'Nagpur / Coorg oranges.' },

  // ── Oilseeds ──────────────────────────────────────────────────────────────
  { name: 'Soybean',        category: 'OILSEED',   perishabilityLevel: 'LOW',      shelfLifeHours: 4320, requiresRefrigeration: false, isActive: true, description: 'Soybean grain/seed.' },
  { name: 'Groundnut',      category: 'OILSEED',   perishabilityLevel: 'LOW',      shelfLifeHours: 2160, requiresRefrigeration: false, isActive: true, description: 'Groundnut / peanut.' },
  { name: 'Sunflower Seeds',category: 'OILSEED',   perishabilityLevel: 'LOW',      shelfLifeHours: 4320, requiresRefrigeration: false, isActive: true, description: 'Sunflower oil seeds.' },
  { name: 'Mustard Seeds',  category: 'OILSEED',   perishabilityLevel: 'LOW',      shelfLifeHours: 8760, requiresRefrigeration: false, isActive: true, description: 'Sarson / mustard seeds.' },

  // ── Spices ────────────────────────────────────────────────────────────────
  { name: 'Turmeric',       category: 'SPICE',     perishabilityLevel: 'LOW',      shelfLifeHours: 8760, requiresRefrigeration: false, isActive: true, description: 'Raw / dry turmeric.' },
  { name: 'Chilli (Dry)',   category: 'SPICE',     perishabilityLevel: 'LOW',      shelfLifeHours: 8760, requiresRefrigeration: false, isActive: true, description: 'Dried red chillies.' },
  { name: 'Coriander Seeds',category: 'SPICE',     perishabilityLevel: 'LOW',      shelfLifeHours: 8760, requiresRefrigeration: false, isActive: true, description: 'Dried coriander seeds.' },
  { name: 'Cumin (Jeera)',  category: 'SPICE',     perishabilityLevel: 'LOW',      shelfLifeHours: 8760, requiresRefrigeration: false, isActive: true, description: 'Cumin seeds.' },

  // ── Dairy ─────────────────────────────────────────────────────────────────
  { name: 'Milk (Raw)',     category: 'DAIRY',     perishabilityLevel: 'CRITICAL',  shelfLifeHours: 6,   requiresRefrigeration: true,  isActive: true, description: 'Raw/unprocessed milk.' },
  { name: 'Paneer',         category: 'DAIRY',     perishabilityLevel: 'CRITICAL',  shelfLifeHours: 48,  requiresRefrigeration: true,  isActive: true, description: 'Fresh cottage cheese.' },

  // ── Other ─────────────────────────────────────────────────────────────────
  { name: 'Sugarcane',      category: 'OTHER',     perishabilityLevel: 'MEDIUM',   shelfLifeHours: 48,   requiresRefrigeration: false, isActive: true, description: 'Raw sugarcane stalks.' },
  { name: 'Cotton',         category: 'OTHER',     perishabilityLevel: 'LOW',      shelfLifeHours: 8760, requiresRefrigeration: false, isActive: true, description: 'Raw cotton bolls.' },
];

async function seed() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.error('MONGODB_URI not set. Check your .env file.');
    process.exit(1);
  }

  await mongoose.connect(uri);
  console.log(`Connected to MongoDB: ${uri}`);

  let inserted = 0;
  let skipped  = 0;

  for (const crop of CROPS) {
    const result = await Crop.updateOne(
      { name: crop.name },           // match by unique name
      { $setOnInsert: crop },         // only insert if new
      { upsert: true }
    );
    if (result.upsertedCount > 0) {
      console.log(`  ✓ Inserted: ${crop.name}`);
      inserted++;
    } else {
      skipped++;
    }
  }

  console.log(`\nSeed complete — ${inserted} inserted, ${skipped} already existed.`);
  await mongoose.disconnect();
}

seed().catch((err) => {
  console.error('Seed failed:', err.message);
  process.exit(1);
});
