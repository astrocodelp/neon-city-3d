// Pre-written street-job text for js/jobs.js. Pure data, original to Neon City: titles and pitches
// are picked by the job's seed, so a seed always reads the same. {district}, {place}, {model} and
// {sec} are filled in by the generator. When Gemini Nano is ready the game may ask it for a fresher
// title and pitch (jobs.js refineJobText); every answer is length-checked and falls back to this pool.
export const JOB_TEXT = {
  courier: {
    label: 'Courier run',
    titles: ['Last Train Parcel', 'Sealed Envelope', 'Cold Delivery', 'Midnight Manifest', 'Paper Heart', 'Rush Order', 'Quiet Package', 'Favour Run'],
    pitches: [
      'A sealed envelope has to reach {place} in {district} before its owner stops answering. Do not open it and do not dawdle.',
      'The fixer who paid for this package wants it on a doorstep in {district} inside {sec} seconds. Nobody will ask what is inside.',
      'Somebody on the line says a courier just cancelled. You are now the courier. {place}, {district}, fast.',
      'A drive of stolen receipts needs to land at {place} before the audit opens. The clock is already running.',
      'Small bag, big tip. Get it to {place} in {district} before the shift change swallows the street.',
      'A rival crew is five minutes behind this parcel. Beat them to {place}.',
      'Take this to {place} in {district} and walk away. The sooner it lands, the better it pays.',
      'Dex swears this is the easiest money in {district}. He is wrong, but it is still good money.',
    ],
  },
  steal: {
    label: 'Car job',
    titles: ['Plate Swap', 'Borrowed Wheels', 'Showroom Ghost', 'Keys Optional', 'Quiet Lift', 'Special Order', 'The Collector', 'Night Garage'],
    pitches: [
      'A buyer in {district} wants one specific ride: the {model} parked near {place}. Take it and bring it to the drop.',
      'The {model} by {place} is on somebody\'s wish list. Lift it, drive it clean and deliver it in {sec} seconds.',
      'Patch needs the right {model} for a swap and the right one is sitting in {district}. Fetch it.',
      'A client pays double for a {model} that has not been reported yet. It is parked near {place}. Be quick.',
      'Special order: one {model}, no scratches. The target is by {place}; the drop is marked on your map.',
      'The {model} near {place} is bait for a crew that bets nobody will take it. Prove them wrong.',
    ],
  },
  hold: {
    label: 'Hold the ring',
    titles: ['Signal Hold', 'Stand Your Ground', 'The Long Minute', 'Relay Watch', 'Ring of Static', 'Hold the Line', 'Anchor Point', 'Dead Air'],
    pitches: [
      'A relay at {place} in {district} needs a body in the ring for {sec} seconds while its handshake completes. Do not leave the ring.',
      'Mara wants {place} held for {sec} seconds. Step out of the ring and the clock slips back.',
      'The signal only locks while somebody stands at {place} in {district}. Stay put for {sec} seconds and keep your head down.',
      'Someone has to be seen standing at {place} for {sec} seconds. Nobody will ask you to explain why.',
      'Stand in the ring at {place} in {district}. Every second you hold it is a second the street stays quiet.',
      'The handshake takes {sec} seconds and dies if the ring goes empty. Hold {place}, {district}.',
    ],
  },
  getaway: {
    label: 'Getaway',
    titles: ['Clean Exit', 'Burn the Trail', 'Ghost Lane', 'No Witnesses', 'Cooling Off', 'The Fast Way Out', 'Shake Them', 'Lights Out'],
    pitches: [
      'The street is hot and the crew is gone. Take a car, shake the heat and park in the ring at {place} in {district}.',
      'You were seen. Lose the attention first, then stop in the ring at {place}. A hot car at the drop gets nobody paid.',
      'Everybody scattered. Somebody has to drive. Get to {place} in {district} with the heat down before the block is sealed.',
      'The alarm is already ringing. Reach {place} in {district} in a car, with nobody on your tail.',
      'Ride out, ride quiet. The drop at {place} pays only if you arrive cold.',
      'This is the part of the plan nobody rehearsed. Get to {place}, and do not bring company.',
    ],
  },
  tail: {
    label: 'Tail',
    titles: ['Shadow Work', 'Long Look', 'Two Cars Back', 'Quiet Pursuit', 'Eyes on the Plate', 'Follow Through', 'Slow Burn', 'Loose Tail'],
    pitches: [
      'A traffic car near {place} in {district} is carrying someone worth watching. Stay within {radius} metres of it for {sec} seconds.',
      'Victor wants to know where one car goes. Keep it in sight, keep it within {radius} metres, and do not get close enough to be noticed.',
      'Follow the marked car for {sec} seconds. Lose it for too long and the lead goes cold.',
      'Do not pass it, do not honk. Stay within {radius} metres of the marked car for {sec} seconds.',
      'The driver ahead has a habit of meeting the wrong people. Learn the route; stay near for {sec} seconds.',
      'Eyes on the plate. {sec} seconds within {radius} metres and the fixer pays.',
    ],
  },
};
