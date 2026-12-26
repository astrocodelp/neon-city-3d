"""Who the 23 people are. Numbers 0..1 are MakeHuman's own sliders; ids are asset folders. Nobody here is modelled on a real person."""
def race(african=0, asian=0, caucasian=0): return {'african': african, 'asian': asian, 'caucasian': caucasian}
def man(**k): return {'gender': 1, 'age': .5, 'muscle': .54, 'weight': .48, 'height': .52, 'ideal': .6, 'brows': 'eyebrow009', 'tall': 1.79, **k}
def woman(**k): return {'gender': 0, 'age': .5, 'muscle': .5, 'weight': .45, 'height': .6, 'ideal': .8, 'brows': 'eyebrow001', 'tall': 1.69, **k}
def wear(id, tris, **k): return {'id': id, 'tris': tris, **k}
def shoes(id='shoes03', dye=None, **k): return wear(id, 620, focus=.8, **({'dye': dye} if dye else {}), **k)
TEE, WTEE, TEE6 = {'erase': [(.49, .09, .625, .23)]}, {'erase': [(.71, .145, .875, .31)]}, {'erase': [(.19, .10, .30, .17), (.44, .12, .63, .21), (.73, .15, .76, .18)]}

CAST = {
    'NC7_Player_01_001': man(tall=1.8, race=race(caucasian=.7, asian=.3), muscle=.7, height=.58, skin='young_caucasian_male', eyes='brown', details={'chin/chin-width-incr': .3, 'nose/nose-hump-incr': .2},
        wear=[shoes('shoes02', '#3a3735'), wear('male_casualsuit05', 3300, dye={'top': '#23262b', 'legs': '#2b3850'})], hair={'id': 'short04', 'dye': '#211a16'}),
    'NC7_Pedestrian_02_001': man(tall=1.8, race=race(african=.35, caucasian=.65), muscle=.8, skin='toigo_light_skin_male_bronze', eyes='brown', details={'head/head-square': .4},
        wear=[shoes('shoes05'), wear('male_casualsuit04', 2900, dye={'top': '#7d8790', 'legs': '#20242c'}, **TEE)], hair={'id': 'short02', 'dye': '#1d1612'}),
    'NC7_Pedestrian_03_001': man(tall=1.75, race=race(caucasian=.8, african=.2), age=.68, weight=.62, height=.48, skin='jartur69_middleage_slavic_male_with_genitals_and_beard', tone=(1.12, 1, .9, .8), eyes='brown', details={'nose/nose-hump-incr': .5, 'nose/nose-scale-vert-incr': .2},
        wear=[shoes('shoes01'), wear('male_casualsuit01', 3100, dye={'top': '#8a9a7c', 'legs': '#3a332c'})], hair={'id': 'short02', 'dye': '#2b2320'}),
    'NC7_Pedestrian_04_001': man(tall=1.82, race=race(caucasian=1), height=.62, muscle=.55, weight=.42, skin='young_caucasian_male2', eyes='green', details={'head/head-oval': .5},
        wear=[shoes('shoes01'), wear('male_casualsuit03', 3000, dye={'top': '#6d2430', 'legs': '#1c2027'}, contrast=.9)], hair={'id': 'short04', 'dye': '#5a3a22'}),
    'NC7_Pedestrian_05_001': woman(tall=1.69, race=race(caucasian=.8, asian=.2), skin='toigo_light_skin_with_natural_makeup', eyes='bluegreen',
        wear=[shoes('toigo_ballet_flats', '#17161a'), wear('female_elegantsuit01', 2700, dye={'top': '#d9d4cb', 'legs': '#22252d'}, contrast=.8)], stockings=('#2a2428', .55), hair={'id': 'toigo_curled_under_bob', 'dye': '#4a2a1a'}),
    'NC7_Pedestrian_06_001': woman(tall=1.64, race=race(asian=1), height=.5, skin='young_asian_female', eyes='brown',
        wear=[shoes('shoes05'), wear('female_casualsuit01', 2700, dye={'top': '#e0b23c', 'legs': '#4a688f'}, **WTEE)], hair={'id': 'ponytail01', 'dye': '#1a1514'}),
    'NC7_Pedestrian_07_001': woman(tall=1.72, race=race(african=.45, caucasian=.55), age=.6, height=.66, skin='cutoff3d_indian_female_skin', eyes='brown', details={'cheek/*-cheek-bones-incr': .5},
        wear=[shoes('toigo_ankle_boots_female', '#1b1a1e'), wear('toigo_female_suit_2', 3300, dye='#31557a', cloth=.5)], hair={'id': 'toigo_blunt_bob', 'dye': '#1f1614'}),
    'NC7_Pedestrian_08_001': woman(tall=1.67, race=race(caucasian=.5, asian=.5), weight=.52, skin='cutoff3d_indian_female_skin', eyes='brown', tone=(.9, 1, .97, .93),
        wear=[shoes('toigo_ankle_boots_female', '#4a2f20'), wear('toigo_wool_pants', 1100, dye='#3b3a40'), wear('toigo_fisherman_sweater', 1700, dye='#3d7a74')], hair={'id': 'toigo_curled_under_bob_with_bangs', 'dye': '#241a17'}),
    'NC7_Pedestrian_09_001': man(tall=1.74, race=race(caucasian=1), age=.9, weight=.6, muscle=.45, height=.45, skin='old_caucasian_male', eyes='blue',
        wear=[shoes('shoes01'), wear('toigo_wool_pants', 1100, dye='#8b7a5e'), wear('namuhekam_male_polo_shirt', 1500, dye='#46607f')], hair={'id': 'short02', 'dye': '#a9a6a1'}, browDye='#8d8a86'),
    'NC7_Pedestrian_10_001': woman(tall=1.7, race=race(african=1), skin='young_african_female', eyes='brown', tone=(.82, 1, .93, .88), height=.62,
        wear=[shoes('toigo_ballet_flats', '#2a1c18'), wear('toigo_shift_dress', 2300, dye='#d0662f')], hair={'id': 'afro01', 'dye': '#1b1412', 'tris': 1700, 'grow': .16}),
    'NC7_Pedestrian_11_001': man(tall=1.86, race=race(african=.8, caucasian=.2), muscle=.92, weight=.58, height=.62, skin='young_african_male', tone=(.85, 1, .94, .9), eyes='brown', details={'head/head-square': .6, 'chin/chin-width-incr': .5},
        wear=[shoes('shoes06', '#26262a'), wear('male_casualsuit04', 2900, dye={'top': '#a8262c', 'legs': '#22242a'}, **TEE)], hair=None),
    'NC7_Pedestrian_12_001': woman(tall=1.71, race=race(caucasian=1), skin='toigo_light_skin_female_ginger_with_makeup', eyes='green', height=.64,
        wear=[shoes('toigo_ankle_boots_female', '#1c1a1d'), wear('toigo_halter_dress_knee_length', 2300, dye='#1f5b4c')], stockings=('#1c1a20', .7), hair={'id': 'toigo_inverted_bob', 'dye': '#8a3a1c'}),
    'NC7_Pedestrian_13_001': man(tall=1.78, race=race(african=1), age=.6, height=.55, skin='middleage_african_male', tone=(.82, 1, .93, .88), eyes='brown',
        wear=[shoes('shoes02', '#6b4a30'), wear('male_casualsuit06', 2900, dye={'top': '#d8cdb4', 'legs': '#3c4d66'}, **TEE6)], hair={'id': 'short01', 'dye': '#15110f'}),
    'NC7_Pedestrian_14_001': man(tall=1.76, race=race(asian=1), age=.55, weight=.46, height=.5, skin='young_asian_male', eyes='brown',
        wear=[shoes('shoes03'), wear('toigo_male_suit_3', 3400, dye='#5b6470', cloth=.3)], hair={'id': 'short04', 'dye': '#161314'}),
    'NC7_Pedestrian_15_001': woman(tall=1.63, race=race(caucasian=.9, asian=.1), age=.9, weight=.6, height=.42, skin='old_caucasian_female', eyes='grey',
        wear=[shoes('toigo_ballet_flats', '#33262a'), wear('toigo_long_full_skirt', 1500, dye='#4a3f58', contrast=.3), wear('toigo_fisherman_sweater', 1700, dye='#b08a92')], stockings=('#4a3c3c', .6), hair={'id': 'toigo_curled_under_bob', 'dye': '#aaa6a1'}, browDye='#8d8a86'),
    'NC7_Pedestrian_16_001': woman(tall=1.7, race=race(african=.5, asian=.2, caucasian=.3), skin='toigo_light_skin_female_bronze_with_makeup', tone=(1.1, .95, .88, .82), eyes='brownlight',
        wear=[shoes('toigo_ankle_boots_female', '#15151a'), wear('toigo_wool_pants', 1100, dye='#1d1c22'), wear('toigo_basic_tucked_t-shirt', 1400, dye='#7a4fa0')], hair={'id': 'long01', 'dye': '#2c1c16'}),
    'NC7_Police_17_001': man(tall=1.82, race=race(caucasian=.75, african=.25), age=.58, muscle=.75, height=.62, skin='middleage_caucasian_male', eyes='brown',
        wear=[shoes('shoes03', '#121214'), wear('male_casualsuit01', 2700, dye={'top': '#27375c', 'legs': '#1d2540'}, contrast=.85, legContrast=.4)], hair={'id': 'short02', 'dye': '#2a211c', 'under': ('above', .62), 'tris': 700}, extra=['vest', 'cap']),
    'NC7_Police_18_001': woman(tall=1.75, race=race(african=.75, caucasian=.25), muscle=.62, height=.68, skin='middleage_african_female', tone=(.8, 1, .93, .88), eyes='brown',
        wear=[shoes('shoes03', '#121214'), wear('male_casualsuit01', 2700, dye={'top': '#27375c', 'legs': '#1d2540'}, contrast=.85, legContrast=.4)], hair={'id': 'short01', 'dye': '#17120f', 'under': ('above', .62), 'tris': 700}, extra=['vest', 'cap']),
    # Patch, a gruff mechanic
    'NC7_BusinessOwner_19_001': man(tall=1.79, race=race(caucasian=1), age=.75, muscle=.75, weight=.72, height=.55, skin='jartur69_old_slavic_male_with_genitals_and_beard', eyes='grey', details={'nose/nose-width2-incr': .4},
        wear=[shoes('shoes02', '#3b2a1e'), wear('male_worksuit01', 3200, dye='#3e5a78', cloth=.55), wear('toigo_maga_hat', 500, blank=True, dye='#6b2f22')], hair={'id': 'short02', 'dye': '#6e6a66', 'under': ('above', .98), 'tris': 700}, browDye='#5c5650'),
    # Victor Sato, a cold executive
    'NC7_BusinessOwner_20_001': man(tall=1.8, race=race(asian=.85, caucasian=.15), age=.72, weight=.45, height=.6, skin='middleage_asian_male', eyes='brown', details={'cheek/*-cheek-bones-incr': .5, 'head/head-rectangular': .3},
        wear=[shoes('shoes03', '#0e0e10'), wear('toigo_male_double-breasted_suit', 3400, dye='#1f232c', cloth=.3)], hair={'id': 'short04', 'dye': '#77787c'}, browDye='#3a3636'),
    # Dex Holloway, fixer and information broker
    'NC7_BusinessOwner_21_001': man(tall=1.83, race=race(african=.9, caucasian=.1), age=.6, weight=.42, height=.6, skin='mindfront_skin_male_african_middleage', eyes='brownlight', details={'chin/chin-prominent-incr': .3},
        wear=[shoes('shoes01'), wear('male_casualsuit05', 3300, dye={'top': '#5a4630', 'legs': '#25272d'}), wear('fedora01', 420, dye='#3a2e25'), wear('spamrakuen_tbm_glasses_frames_01', 260)], hair={'id': 'short01', 'dye': '#15110f', 'under': ('above', .85), 'tris': 700}),
    # Luna Reyes, street artist
    'NC7_BusinessOwner_22_001': woman(tall=1.65, race=race(caucasian=.6, african=.2, asian=.2), height=.5, skin='toigo_light_skin_female_bronze', eyes='brown',
        wear=[shoes('shoes06', '#c2475a'), wear('female_casualsuit01', 2700, dye={'top': '#24252b', 'legs': '#6b7f94'}, **WTEE)], hair={'id': 'toigo_inverted_bob_with_bangs', 'dye': '#2a8f95'}, browDye='#2a1d18'),
    # Mara Chen, nightclub owner
    'NC7_BusinessOwner_23_001': woman(tall=1.73, race=race(asian=.85, caucasian=.15), age=.58, height=.68, skin='middleage_asian_female', eyes='brown', details={'cheek/*-cheek-bones-incr': .4},
        wear=[shoes('toigo_stiletto_booties', '#141216'), wear('toigo_female_double-breasted_suit', 3400, dye='#5e1628', cloth=.3)], hair={'id': 'toigo_blunt_bob_with_bangs', 'dye': '#141114'}),
}
