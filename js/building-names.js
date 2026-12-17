export const BUILDING_NAMES = {
  BEK_Studios: 'Signal Works',
  Nexus_Cafe: 'Copper Kettle',
  Neon_Bank: 'Meridian Trust',
  After_Dark_Nightclub: 'Violet Hour',
  Neon_Motors_Garage: 'Torque Works',
  Player_Apartment: 'Beacon Studio',
  Skyline_Loft: 'Glassline Loft',
  Garden_Flat: 'Juniper Flat',
  Switchback_Suite: 'Apex Suite',
  Police_Station: 'South Precinct',
  Neon_Casino: 'Prism Casino',
  Astrocode_HQ: 'Orion Data Annex',
  Daybreak_Market: 'Daybreak Market',
  Prism_Strand_Salon: 'Prism Strand Salon',
  Ironcomb_Barber: 'Ironcomb Barbershop',
  Ionworks_Armory: 'Ionworks Armory',
  Meridian_Motors: 'Meridian Motors',
};

export const buildingName = file => BUILDING_NAMES[file] ?? file.replaceAll('_', ' ');

export const replacedSign = name => /^(?:(?:AFTER[ _]DARK|BEK[ _]STUDIOS|NEON[ _]MOTORS)(?:[._0-9]|$)|NC21[ _]Astrocode[ _](?:Entrance[ _](?:Logo|Text|Subtitle)|Roof[ _]Logo|Official[ _]Logo))/i.test(name);
