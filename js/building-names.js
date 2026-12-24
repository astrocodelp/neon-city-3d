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
  Ionworks_Armory: 'Ammo Nation', // the only place this name is written
  Meridian_Motors: 'Meridian Motors',
  Sunburst_Market: 'Sunburst Market',
  Meridian_Bank: 'Meridian Bank',
  Neon_Gym: 'Neon Gym',
  Underground_Fight_Club: 'The Pit Underground',
};

export const buildingName = file => BUILDING_NAMES[file] ?? file.replaceAll('_', ' ');

// Letters in the city tiles that are not shown: the place has a new name, or there never was a door under them.
export const replacedSign = name => /^(?:(?:AFTER[ _]DARK|BEK[ _]STUDIOS|NEON[ _]MOTORS|NEON[ _]BANK|NEON[ _]MARKET|NIGHT[ _]CLUB|CITY[ _]MOTORS|NEON[ _]GARAGE)(?:[._0-9]|$)|NC21[ _]Astrocode[ _](?:Entrance[ _](?:Logo|Text|Subtitle)|Roof[ _]Logo|Official[ _]Logo))/i.test(name);
