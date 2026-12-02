/*
 * Survey content. Each question is one screen.
 *
 * type:      consent | single | multi | text | textarea | scale | place | gps
 * options:   [value, label] pairs. Values are what get stored in the database.
 * other:     adds an "Other" choice with a text box (stored as <id>_other)
 * exclusive: option value that clears the others when chosen (e.g. "none")
 * max:       most options allowed in a multi question
 * showIf:    function(answers) → true/false, for follow-up questions
 * optional:  true lets people skip the question
 */
(function () {
  const yesNoDk = [['yes', 'Yes'], ['no', 'No'], ['dont_know', "Don't know"]];

  window.SURVEY = {
    version: '2026.1',

    sections: [
      { id: 'start', title: 'Before we begin' },
      { id: 'you', title: 'About you' },
      { id: 'place', title: 'Where you live' },
      { id: 'farm', title: 'Your farm' },
      { id: 'wildlife', title: 'Wild animals and crops' },
      { id: 'land', title: 'Land, water and forest' },
      { id: 'family', title: 'Effects on your family' },
      { id: 'ideas', title: 'What would help' }
    ],

    questions: [
      /* ---------- Before we begin ---------- */
      {
        id: 'consent', section: 'start', type: 'consent',
        title: 'Thank you for taking part',
        body: [
          'This survey is part of a student science project. We want to learn how wild animals, soil loss and changing water sources are affecting farms in hilly villages.',
          'It takes about 8 minutes. Your name is optional, and you can skip questions marked optional. Answers are used only for this project and are reported as totals, never individually.'
        ],
        agree: 'I agree, start the survey'
      },
      {
        id: 'filled_by', section: 'start', type: 'single',
        title: 'Who is filling in this form?',
        options: [
          ['self', "I'm answering for myself"],
          ['interviewer', "I'm a student recording someone else's answers"]
        ]
      },
      {
        id: 'interviewer_name', section: 'start', type: 'text',
        title: 'Your name, as the interviewer',
        help: 'Saved with each response you record, so your team can track who collected what.',
        placeholder: 'Full name',
        showIf: a => a.filled_by === 'interviewer'
      },
      {
        id: 'respondent_name', section: 'start', type: 'text', optional: true,
        title: a => a.filled_by === 'interviewer' ? 'Name of the person answering' : 'What is your name?',
        help: 'Optional. Leave blank to stay anonymous.',
        placeholder: 'Name'
      },

      /* ---------- About you ---------- */
      {
        id: 'age_group', section: 'you', type: 'single',
        title: 'Which age group are you in?',
        options: [['under_18', 'Under 18'], ['18_30', '18 – 30'], ['31_45', '31 – 45'], ['46_60', '46 – 60'], ['over_60', 'Above 60']]
      },
      {
        id: 'gender', section: 'you', type: 'single',
        title: 'Gender',
        options: [['female', 'Female'], ['male', 'Male'], ['other', 'Other'], ['no_say', 'Prefer not to say']]
      },
      {
        id: 'occupation', section: 'you', type: 'single',
        title: 'What is your main work?',
        options: [
          ['farming', 'Farming is my main work'],
          ['farming_plus', 'Farming, along with other work'],
          ['livestock', 'Mainly livestock rearing'],
          ['farm_labour', 'Farm labour on others’ land'],
          ['not_farming', 'I don’t farm now'],
          ['student', 'Student']
        ],
        other: true
      },
      {
        id: 'years_in_village', section: 'you', type: 'single',
        title: 'How long have you lived in this village?',
        options: [['lt5', 'Less than 5 years'], ['5_15', '5 – 15 years'], ['15_30', '15 – 30 years'], ['gt30', 'More than 30 years'], ['lifetime', 'All my life']]
      },

      /* ---------- Where you live ---------- */
      {
        id: 'place', section: 'place', type: 'place',
        title: 'Where is your village?',
        help: 'Village and district are needed so we can map the results.'
      },
      {
        id: 'altitude_band', section: 'place', type: 'single',
        title: 'Roughly how high is your village?',
        help: 'A guess is fine. Many phones show altitude in the compass or weather app.',
        options: [['lt1000', 'Below 1,000 m'], ['1000_1500', '1,000 – 1,500 m'], ['1500_2000', '1,500 – 2,000 m'], ['2000_2500', '2,000 – 2,500 m'], ['gt2500', 'Above 2,500 m'], ['not_sure', 'Not sure']]
      },
      {
        id: 'gps', section: 'place', type: 'gps', optional: true,
        title: 'Add your location to the map?',
        help: 'Optional. Your phone shares its approximate position once. It is stored only to plot results on a map.'
      },

      /* ---------- Your farm ---------- */
      {
        id: 'land_size', section: 'farm', type: 'single',
        title: 'How much farmland does your family cultivate?',
        help: '1 acre is about 20 nali, or 2.5 bigha in many hill districts.',
        options: [['none', 'No farmland'], ['lt0_5', 'Less than ½ acre'], ['0_5_1', '½ – 1 acre'], ['1_2_5', '1 – 2½ acres'], ['2_5_5', '2½ – 5 acres'], ['gt5', 'More than 5 acres']]
      },
      {
        id: 'crops', section: 'farm', type: 'multi',
        title: 'Which crops do you grow?',
        help: 'Choose all that apply.',
        showIf: a => a.land_size !== 'none',
        options: [
          ['paddy', 'Rice / paddy'], ['wheat', 'Wheat'], ['maize', 'Maize'],
          ['millets', 'Millets (mandua, jhangora, ragi)'], ['pulses', 'Pulses (rajma, gahat, urad)'],
          ['potato', 'Potato'], ['vegetables', 'Vegetables'], ['fruits', 'Fruit (apple, citrus, plum)'],
          ['spices', 'Ginger, turmeric or cardamom'], ['tea_coffee', 'Tea or coffee'], ['fodder', 'Fodder grass']
        ],
        other: true
      },
      {
        id: 'irrigation', section: 'farm', type: 'multi',
        title: 'Where does water for your fields come from?',
        help: 'Choose all that apply.',
        showIf: a => a.land_size !== 'none',
        options: [
          ['rain', 'Rain only'], ['spring', 'Springs or streams (naula, dhara, gadhera)'],
          ['guhl', 'Small channel (guhl, kuhl)'], ['tank', 'Tank or pond'],
          ['pipe', 'Pipeline or government scheme'], ['borewell', 'Borewell or handpump']
        ],
        other: true
      },
      {
        id: 'cultivated_change', section: 'farm', type: 'single',
        title: 'Compared with 10 years ago, the land your family cultivates is…',
        showIf: a => a.land_size !== 'none',
        options: [['much_less', 'Much less'], ['less', 'Somewhat less'], ['same', 'About the same'], ['more', 'More']]
      },
      {
        id: 'fallow_reasons', section: 'farm', type: 'multi',
        title: 'Why is less land being farmed now?',
        help: 'Choose all that apply.',
        showIf: a => a.cultivated_change === 'much_less' || a.cultivated_change === 'less',
        options: [
          ['wildlife', 'Damage by wild animals'], ['water', 'Less rain or water'],
          ['migration', 'Family members moved away'], ['income', 'Farming earns too little'],
          ['labour', 'Not enough hands to work'], ['soil', 'Soil has become poor'],
          ['landslide', 'Landslides or erosion']
        ],
        other: true
      },

      /* ---------- Wild animals and crops ---------- */
      {
        id: 'crop_damage_frequency', section: 'wildlife', type: 'single',
        title: 'How often do wild animals damage your crops?',
        options: [['daily', 'Almost every day'], ['weekly', 'Every week'], ['monthly', 'Every month'], ['seasonal', 'A few times a season'], ['rarely', 'Rarely'], ['never', 'Never']]
      },
      {
        id: 'animals', section: 'wildlife', type: 'multi',
        title: 'Which animals cause the damage?',
        help: 'Choose all that apply.',
        showIf: a => a.crop_damage_frequency && a.crop_damage_frequency !== 'never',
        options: [
          ['wild_boar', 'Wild boar'], ['monkey', 'Monkeys (rhesus macaque)'], ['langur', 'Langur'],
          ['porcupine', 'Porcupine'], ['deer', 'Barking deer or sambar'], ['bear', 'Himalayan black bear'],
          ['elephant', 'Elephant'], ['gaur', 'Gaur (Indian bison)'], ['birds', 'Parakeets and other birds'],
          ['rodents', 'Rats and other rodents']
        ],
        other: true
      },
      {
        id: 'worst_animal', section: 'wildlife', type: 'single',
        title: 'Which one causes the most loss?',
        showIf: a => Array.isArray(a.animals) && a.animals.length > 1,
        optionsFrom: 'animals'
      },
      {
        id: 'damage_season', section: 'wildlife', type: 'multi',
        title: 'When does most damage happen?',
        help: 'Choose all that apply.',
        showIf: a => a.crop_damage_frequency && a.crop_damage_frequency !== 'never',
        options: [['sowing', 'At sowing'], ['growing', 'While crops are growing'], ['harvest', 'Close to harvest'], ['storage', 'After harvest, in storage'], ['all_year', 'All year round']]
      },
      {
        id: 'damage_time', section: 'wildlife', type: 'single',
        title: 'At what time of day?',
        showIf: a => a.crop_damage_frequency && a.crop_damage_frequency !== 'never',
        options: [['day', 'Mostly during the day'], ['night', 'Mostly at night'], ['both', 'Both day and night']]
      },
      {
        id: 'crop_loss_band', section: 'wildlife', type: 'single',
        title: 'In a typical year, how much of your harvest is lost to wild animals?',
        showIf: a => a.crop_damage_frequency && a.crop_damage_frequency !== 'never',
        options: [['lt10', 'Less than 10%'], ['10_25', '10 – 25%'], ['25_50', '25 – 50%'], ['gt50', 'More than half'], ['not_sure', 'Not sure']]
      },
      {
        id: 'crops_stopped', section: 'wildlife', type: 'single',
        title: 'Have you stopped growing any crop because of wild animals?',
        showIf: a => a.crop_damage_frequency && a.crop_damage_frequency !== 'never',
        options: [['yes', 'Yes'], ['no', 'No']]
      },
      {
        id: 'crops_stopped_which', section: 'wildlife', type: 'text', optional: true,
        title: 'Which crops did you stop growing?',
        placeholder: 'For example: maize, potato',
        showIf: a => a.crops_stopped === 'yes'
      },
      {
        id: 'livestock_loss', section: 'wildlife', type: 'single',
        title: 'In the last year, did you lose any livestock to wild animals?',
        options: [['no', 'No'], ['1_2', 'Yes, 1 or 2 animals'], ['gt2', 'Yes, more than 2'], ['no_livestock', "We don't keep livestock"]]
      },
      {
        id: 'human_injury', section: 'wildlife', type: 'single',
        title: 'In the last 5 years, has anyone in your village been hurt by a wild animal?',
        options: yesNoDk
      },
      {
        id: 'protection', section: 'wildlife', type: 'multi',
        title: 'How do you protect your fields?',
        help: 'Choose all that apply.',
        exclusive: 'nothing',
        options: [
          ['night_watch', 'Staying up at night to guard'], ['wire_fence', 'Wire or barbed fence'],
          ['solar_fence', 'Solar electric fence'], ['stone_wall', 'Stone wall'],
          ['noise', 'Noise — drums, tins, crackers'], ['dogs', 'Dogs'], ['scarecrow', 'Scarecrows'],
          ['crop_change', 'Growing crops animals avoid'], ['group_patrol', 'Village group patrols'],
          ['nothing', 'Nothing']
        ],
        other: true
      },
      {
        id: 'protection_effect', section: 'wildlife', type: 'scale',
        title: 'How well do these methods work?',
        showIf: a => Array.isArray(a.protection) && a.protection.length && !a.protection.includes('nothing'),
        min: 1, max: 5, minLabel: 'Not at all', maxLabel: 'Very well'
      },
      {
        id: 'wildlife_trend', section: 'wildlife', type: 'single',
        title: 'Compared with 10 years ago, wild animals come to the fields…',
        options: [['much_more', 'Much more often'], ['more', 'More often'], ['same', 'About the same'], ['less', 'Less often'], ['much_less', 'Much less often']]
      },

      /* ---------- Land, water and forest ---------- */
      {
        id: 'soil_erosion', section: 'land', type: 'single',
        title: 'Does rain wash topsoil away from your fields?',
        options: [['a_lot', 'Yes, a lot'], ['some', 'Some'], ['a_little', 'A little'], ['none', 'Not at all']]
      },
      {
        id: 'springs_trend', section: 'land', type: 'single',
        title: 'Springs and streams near your village are…',
        options: [['dried', 'Drying up completely'], ['less', 'Flowing less than before'], ['same', 'About the same'], ['more', 'Flowing more'], ['none_nearby', 'No springs nearby']]
      },
      {
        id: 'weather_changes', section: 'land', type: 'multi',
        title: 'What changes in weather have you noticed?',
        help: 'Choose all that apply.',
        exclusive: 'no_change',
        options: [
          ['late_rain', 'Rain comes later than before'], ['less_snow', 'Less snowfall'],
          ['heavy_bursts', 'Short, very heavy rain or cloudbursts'], ['dry_spells', 'Longer dry spells'],
          ['warm_winters', 'Warmer winters'], ['hail', 'More hailstorms'], ['no_change', 'No change']
        ]
      },
      {
        id: 'forest_fire', section: 'land', type: 'single',
        title: 'How often are there forest fires near your village?',
        options: [['every_year', 'Every year'], ['few_years', 'Every few years'], ['rarely', 'Rarely'], ['never', 'Never']]
      },
      {
        id: 'invasive_weeds', section: 'land', type: 'single',
        title: 'Are weeds like Lantana or gajar ghas (Parthenium) spreading nearby?',
        options: [['a_lot', 'Yes, a lot'], ['some', 'Some'], ['no', 'No'], ['dont_know', "Don't know"]]
      },
      {
        id: 'landslides', section: 'land', type: 'single',
        title: 'In the last 5 years, have landslides damaged fields in your village?',
        options: yesNoDk
      },
      {
        id: 'forest_use', section: 'land', type: 'multi',
        title: 'How does your family use the nearby forest?',
        help: 'Choose all that apply.',
        exclusive: 'none',
        options: [
          ['fodder', 'Fodder and grass'], ['firewood', 'Firewood'], ['leaf_litter', 'Leaf litter for manure'],
          ['water', 'Water'], ['medicinal', 'Medicinal plants'], ['wild_food', 'Wild fruit and food'],
          ['grazing', 'Grazing animals'], ['none', "We don't use it"]
        ]
      },
      {
        id: 'chemicals', section: 'land', type: 'single',
        title: 'Do you use chemical fertiliser or pesticide?',
        showIf: a => a.land_size !== 'none',
        options: [['regularly', 'Regularly'], ['sometimes', 'Sometimes'], ['never', 'Never — only organic or none']]
      },

      /* ---------- Effects on your family ---------- */
      {
        id: 'income_trend', section: 'family', type: 'single',
        title: 'Over the last 10 years, income from farming has…',
        options: [['down_lot', 'Gone down a lot'], ['down', 'Gone down a little'], ['same', 'Stayed about the same'], ['up', 'Gone up']]
      },
      {
        id: 'migration', section: 'family', type: 'single',
        title: 'Has anyone in your family moved out of the village for work?',
        options: [['permanent', 'Yes, for good'], ['seasonal', 'Yes, for part of the year'], ['no', 'No']]
      },
      {
        id: 'compensation_aware', section: 'family', type: 'single',
        title: 'Did you know the government pays compensation for crop loss caused by wild animals?',
        options: [['yes', 'Yes'], ['no', 'No']]
      },
      {
        id: 'compensation_status', section: 'family', type: 'single',
        title: 'Have you ever claimed this compensation?',
        showIf: a => a.compensation_aware === 'yes',
        options: [['received', 'Yes, and I received it'], ['waiting', 'Yes, still waiting'], ['rejected', 'Yes, but it was refused'], ['never', 'No, never claimed']]
      },
      {
        id: 'compensation_barriers', section: 'family', type: 'multi',
        title: 'What stopped you or made it hard?',
        help: 'Choose all that apply.',
        showIf: a => ['never', 'waiting', 'rejected'].includes(a.compensation_status),
        options: [
          ['complicated', 'The process is complicated'], ['documents', 'Too many documents needed'],
          ['too_small', 'The amount is too small'], ['slow', 'Payment takes too long'],
          ['far', 'Office is too far'], ['where', "Didn't know where to apply"]
        ],
        other: true
      },

      /* ---------- What would help ---------- */
      {
        id: 'solutions', section: 'ideas', type: 'multi', max: 3,
        title: 'Which three things would help your village most?',
        help: 'Choose up to three.',
        options: [
          ['community_fence', 'Shared solar fencing for the village'],
          ['fast_compensation', 'Faster, fairer compensation'],
          ['response_team', 'Quick-response team from the forest department'],
          ['safe_crops', 'Support to grow crops animals avoid'],
          ['forest_food', 'Fruit trees and water inside forests for animals'],
          ['spring_revival', 'Reviving springs and water harvesting'],
          ['insurance', 'Crop insurance that covers wildlife damage'],
          ['market', 'Better prices and markets for hill crops'],
          ['training', 'Training in new farming methods']
        ],
        other: true
      },
      {
        id: 'community_willing', section: 'ideas', type: 'single',
        title: 'Would you join a village group to protect fields and forests together?',
        options: [['yes', 'Yes'], ['maybe', 'Maybe'], ['no', 'No']]
      },
      {
        id: 'suggestions', section: 'ideas', type: 'textarea', optional: true,
        title: 'Is there anything else you would like to tell us?',
        help: 'Optional. A story, an idea, or something we didn’t ask about.',
        placeholder: 'Write here…'
      }
    ]
  };

  /* ---------- Shared helpers (used by the survey and the dashboard) ---------- */
  const S = window.SURVEY;
  S.byId = Object.fromEntries(S.questions.map(q => [q.id, q]));

  S.titleFor = function (q, answers) {
    return typeof q.title === 'function' ? q.title(answers || {}) : q.title;
  };

  S.isVisible = function (q, answers) {
    if (!q.showIf) return true;
    try { return !!q.showIf(answers || {}); } catch (e) { return false; }
  };

  // Options for a question, including dynamic ones and the "Other" choice.
  S.optionsFor = function (q, answers) {
    let opts = q.options || [];
    if (q.optionsFrom) {
      const src = S.byId[q.optionsFrom];
      const picked = (answers && answers[q.optionsFrom]) || [];
      opts = picked.map(v => {
        if (v === 'other') return ['other', (answers[q.optionsFrom + '_other'] || '').trim() || 'Other'];
        const hit = (src.options || []).find(o => o[0] === v);
        return [v, hit ? hit[1] : v];
      });
      return opts;
    }
    if (q.other) opts = opts.concat([['other', 'Other']]);
    return opts;
  };

  S.labelFor = function (q, value, answers) {
    if (value === 'other') {
      const txt = answers && (answers[q.id + '_other'] || '').trim();
      if (q.optionsFrom) {
        const src = answers && (answers[q.optionsFrom + '_other'] || '').trim();
        return src ? src : 'Other';
      }
      return txt ? 'Other: ' + txt : 'Other';
    }
    const hit = S.optionsFor(q, answers).find(o => o[0] === value);
    return hit ? hit[1] : String(value);
  };

  // Human-readable answer text, or '' if unanswered.
  S.formatAnswer = function (q, answers) {
    const a = answers || {};
    const v = a[q.id];
    switch (q.type) {
      case 'consent': return a.consent ? 'Agreed' : '';
      case 'single': return v ? S.labelFor(q, v, a) : '';
      case 'multi': return Array.isArray(v) && v.length ? v.map(x => S.labelFor(q, x, a)).join(', ') : '';
      case 'scale': return v ? v + ' out of ' + q.max + (v === q.min ? ' (' + q.minLabel + ')' : v === q.max ? ' (' + q.maxLabel + ')' : '') : '';
      case 'place': return v ? [v.village, v.district, v.state].filter(Boolean).join(', ') : '';
      case 'gps': return v && typeof v.lat === 'number' ? v.lat.toFixed(5) + ', ' + v.lng.toFixed(5) + (v.acc ? ' (±' + Math.round(v.acc) + ' m)' : '') : '';
      default: return (v || '').toString().trim();
    }
  };

  // States and union territories with hill regions, for the location picker.
  window.SURVEY.states = [
    'Uttarakhand', 'Himachal Pradesh', 'Jammu and Kashmir', 'Ladakh', 'Sikkim', 'Arunachal Pradesh',
    'Meghalaya', 'Nagaland', 'Manipur', 'Mizoram', 'Tripura', 'Assam', 'West Bengal',
    'Kerala', 'Karnataka', 'Tamil Nadu', 'Maharashtra', 'Goa', 'Odisha', 'Jharkhand',
    'Chhattisgarh', 'Madhya Pradesh', 'Andhra Pradesh', 'Telangana', 'Gujarat', 'Rajasthan'
  ];
})();
