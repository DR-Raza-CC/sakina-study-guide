// Sakina Study Guide — weekly homework.
// Add a new block to the top of this list for each new homework sheet.
// Mission types: spelling, colsub, predict, compass, discuss.
// "skills" lists the maths from that week. Earlier weeks' skills come back
// in every later homework as a "Remember these!" mission.
// Sheets marked done: true were completed on paper. They get no missions,
// but their spellings and maths keep coming back for review.

// Spelling streak days a grown-up has added (practised away from the app).
window.STREAK_CREDIT = {
  spell: ["2026-11-27", "2026-11-28", "2026-11-29", "2026-11-30", "2026-12-01", "2026-12-02"],
  // Streak surprises to open (days 3 and 5 are golden)
  gifts: { id: "spell-6day-2026-12-02", key: "spell", streaks: [2, 3, 4, 5, 6] }
};

// Days with no screen-time limit or breaks (YYYY-MM-DD).
window.SCREEN_TIME_OFF = ["2026-12-02", "2026-12-07"];

window.HOMEWORK = [
  {
    id: "hw-2026-12-14",
    due: "2026-12-14",
    title: "Brain Buddies week",
    skills: ["arrays"],
    missions: [
      {
        id: "spell", type: "spelling", emoji: "✏️", colour: "teal",
        title: "Spelling: le → ly words",
        mark: "ly",
        sub: "Look, write, check. Then a test!",
        tip: "When a word ends in le, swap the le for ly: gentle → gently, simple → simply, possible → possibly, comfortable → comfortably.",
        words: [
          ["gently", "She gently stroked the kitten."],
          ["simply", "The answer was simply too easy!"],
          ["humbly", "The knight humbly bowed to the queen."],
          ["nobly", "The brave dog nobly guarded the house."],
          ["horribly", "The old milk smelled horribly sour."],
          ["terribly", "I was terribly tired after the long walk."],
          ["possibly", "Could you possibly pass me the salt?"],
          ["incredibly", "The rocket flew incredibly fast."],
          ["comfortably", "The cat slept comfortably on the sofa."],
          ["probably", "It will probably rain tomorrow."]
        ],
        practice: "Listen to each word and spell it.",
        paper: "Write each word 10 times. Then ask a grown-up to test you."
      },
      {
        id: "istate", type: "istate", emoji: "💬", colour: "coral",
        title: "English: I statements",
        sub: "Say how you feel, calmly and clearly",
        practice: "Build I statements, then write your own.",
        paper: "Write an I statement for the scenario: your friend keeps talking while you are trying to explain something. Use: I feel … when you … So can you please …"
      },
      {
        id: "arrays", type: "arrays", emoji: "🔵", colour: "sky",
        title: "Maths: arrays",
        sub: "3, 4 and 8 times tables",
        sums: ["3 × 5", "4 × 6", "8 × 3", "3 × 7", "4 × 4", "8 × 2"],
        practice: "Read and build arrays.",
        paper: "Draw arrays for multiplication calculations from the 3, 4 and 8 times tables. Write the calculation under each one, e.g. 3 rows of 4, 3 × 4 = 12."
      },
      {
        id: "schoolmap", type: "schoolmap", emoji: "🗺️", colour: "teal",
        title: "Geography: my journey to school",
        sub: "Draw a map of your route",
        practice: "Map skills quiz, then plan your route.",
        paper: "Draw a map of your journey to school. Include roads, landmarks and places you pass. Label them and use arrows to show your route. Challenge: add a map key and compass directions."
      },
      {
        id: "breathe", type: "breathe", emoji: "🌬️", colour: "plum",
        title: "Brain Buddies: belly breathing",
        sub: "Practise at different times of the day",
        practice: "Follow the breathing bubble, then log when you did it.",
        paper: "Write down when you practised your belly breathing and when you found it the most helpful."
      }
    ]
  },
  {
    id: "hw-2026-12-07",
    due: "2026-12-07",
    title: "Responsibility week",
    skills: ["estimate"],
    missions: [
      {
        id: "spell", type: "spelling", emoji: "✏️", colour: "teal",
        title: "Spelling: y → ily words",
        mark: "ily",
        sub: "Look, write, check. Then a test!",
        tip: "When a word ends in y, change the y to i, then add ly: happy → happily, busy → busily, lazy → lazily.",
        words: [
          ["happily", "The puppy wagged its tail happily."],
          ["angrily", "The giant stamped his feet angrily."],
          ["lazily", "The cat stretched lazily in the sun."],
          ["easily", "She easily climbed to the top of the climbing frame."],
          ["cheekily", "My brother cheekily ate the last biscuit."],
          ["busily", "The bees buzzed busily around the flowers."],
          ["greedily", "The dog gobbled its dinner greedily."],
          ["messily", "The toddler ate his spaghetti messily."],
          ["wearily", "After the long walk, we sat down wearily."],
          ["clumsily", "I clumsily knocked over my drink."]
        ],
        practice: "Listen to each word and spell it.",
        paper: "Write each word 10 times. Then ask a grown-up to test you."
      },
      {
        id: "estimate", type: "estimate", emoji: "🎯", colour: "sky",
        title: "Maths: estimate, then add",
        sub: "Round to the nearest 100, then use columns",
        sums: [[209, 288], [492, 53], [649, 112], [715, 290], [357, 98], [151, 344]],
        practice: "Learn to estimate, then try 4 sums with new numbers.",
        paper: "For each sum: write your estimate, work out the exact answer with the column method, then say if your estimate was good and how you know."
      },
      {
        id: "selfie", type: "selfie", emoji: "🦸‍♀️", colour: "coral",
        title: "English: me as a story character",
        sub: "Similes and metaphors",
        practice: "Play simile or metaphor, then plan your paragraph.",
        paper: "Write a paragraph describing yourself as a story character: your appearance, personality and talents, with at least 2 similes and 2 metaphors. Challenge: add personification!"
      },
      {
        id: "family", type: "family", emoji: "👨‍👩‍👧", colour: "plum",
        title: "PHSE: my special family",
        sub: "Draw your family with kind words",
        practice: "Sort kind words, then plan words for each person.",
        paper: "Draw your family. Next to each person, write polite adjectives to describe them."
      },
      {
        id: "diary", type: "diary", emoji: "💪", colour: "sun",
        title: "Value of the Month: Responsibility",
        sub: "A job to do every day for 4 or 5 days",
        practice: "Pick your job, then tick it here every day.",
        paper: "Make a Responsibility Diary: what your job was, how many days you did it, one challenge, how it helped someone, and what you learned."
      }
    ]
  },
  {
    id: "hw-2026-11-30",
    due: "2026-11-30",
    title: "Friendship week",
    skills: ["to100"],
    missions: [
      {
        id: "spell", type: "spelling", emoji: "✏️", colour: "teal",
        title: "Spelling: -ly words",
        mark: "ly",
        sub: "Look, write, check. Then a test!",
        tip: "Add ly to a describing word to show HOW something is done: kind → kindly, brave → bravely. Watch out: final → finally and usual → usually have a double l!",
        words: [
          ["kindly", "She kindly shared her crayons with me."],
          ["quickly", "The rabbit ran quickly into its burrow."],
          ["safely", "We crossed the road safely."],
          ["rudely", "The grumpy troll rudely shouted at the goats."],
          ["sweetly", "The bird sang sweetly in the tree."],
          ["strongly", "The wind blew strongly all night."],
          ["bravely", "The knight bravely faced the dragon."],
          ["secretly", "I secretly made a birthday card for Mum."],
          ["finally", "We finally reached the top of the hill."],
          ["usually", "I usually have cereal for breakfast."]
        ],
        practice: "Listen to each word and spell it.",
        paper: "Write each word 10 times. Then ask a grown-up to test you."
      },
      {
        id: "to100", type: "to100", emoji: "💯", colour: "sky",
        title: "Maths: make 100",
        sub: "How much more to make 100?",
        nums: [68, 32, 51, 49, 77, 42, 83, 64, 55, 38],
        practice: "Learn two ways to make 100, then try 5 with new numbers.",
        paper: "Find how much more makes 100 for each number. Use a number line or split the number."
      },
      {
        id: "hand", type: "handwriting", emoji: "🖊️", colour: "coral",
        title: "English: spelling sentences",
        sub: "Neat sentences using your -ly words",
        ownSentences: true,
        words: ["kindly", "quickly", "safely", "rudely", "sweetly", "strongly", "bravely", "secretly", "finally", "usually"],
        paragraph: "My friend kindly and quickly helped me tidy up. We usually cross the road safely. Finally, the knight bravely crept past the sleeping dragon.",
        practice: "Learn tall letters and tails, then look at some example sentences.",
        paper: "Write your own sentences using your spellings, in your neatest handwriting. Challenge: put 2 spellings in one sentence!"
      },
      {
        id: "venn", type: "venn", emoji: "⭕", colour: "plum",
        title: "History: then and now",
        sub: "Stone Age life vs today in a Venn diagram",
        practice: "Sort 9 cards: Stone Age, today, or both?",
        paper: "Draw a Venn diagram. Label one circle 'Palaeolithic times' and the other 'Today'. Write at least 3 things in each part."
      },
      {
        id: "poem", type: "poem", emoji: "💛", colour: "sun",
        title: "Value of the Month: Friendship",
        sub: "Write a friendship poem",
        practice: "Play the rhyme and alliteration game.",
        paper: "Write an acrostic poem (F-R-I-E-N-D-S-H-I-P) or a short rhyming verse about friendship. Use rhyming words and alliteration. Decorate it beautifully!"
      }
    ]
  },
  {
    id: "hw-2026-11-23",
    due: "2026-11-23",
    title: "Stone Age week",
    skills: ["times"],
    // Jobs a grown-up has marked as finished (they still grow the egg).
    markedDone: ["times", "hand", "stone", "day"],
    missions: [
      {
        id: "spell", type: "spelling", emoji: "✏️", colour: "teal",
        title: "Spelling: sound-alike words",
        sub: "Homophones: look, write, check, then a test",
        tip: "More homophones! They sound the same but are spelt differently and mean different things. Listen to the sentence to choose the right one.",
        words: [
          ["berry", "I ate a juicy red berry."],
          ["bury", "Dogs like to bury bones in the garden."],
          ["brake", "Squeeze the brake to stop your bike."],
          ["break", "Be careful not to break the glass."],
          ["meet", "Let's meet at the school gate."],
          ["meat", "Lions eat meat."],
          ["ball", "Kick the ball into the goal!"],
          ["bawl", "The tired baby began to bawl loudly."],
          ["fair", "It is not fair to cheat."],
          ["fare", "Dad paid the bus fare."]
        ],
        pairs: [["berry", "bury"], ["brake", "break"], ["meet", "meat"], ["ball", "bawl"], ["fair", "fare"]],
        hints: { berry: "a small juicy fruit", bury: "hide something under the ground", brake: "makes a bike or car stop", "break": "smash or crack something (or a rest time)", meet: "get together with someone", meat: "food that comes from animals", ball: "a round toy to throw or kick", bawl: "cry very loudly", fair: "treating everyone the same (or a funfair!)", fare: "the money you pay to ride a bus or train" },
        practice: "Listen to each word and spell it. Then try the bonus game!",
        paper: "Write each word 10 times. Then ask a grown-up to test you."
      },
      {
        id: "times", type: "times", emoji: "✖️", colour: "sky",
        title: "Maths: times tables sheet",
        sub: "All 95 questions, in 5 rounds",
        facts: [[6, 12], [10, 4], [10, 7], [4, 2], [8, 11], [9, 8], [5, 7], [6, 11], [5, 3], [9, 9], [12, 6], [8, 5], [12, 12], [12, 5], [6, 8], [4, 3], [2, 8], [8, 9], [12, 11], [7, 11], [3, 11], [11, 9], [3, 2], [6, 9], [2, 12], [4, 12], [4, 9], [5, 3], [11, 3], [12, 8], [10, 2], [4, 5], [8, 2], [10, 10], [6, 9], [9, 4], [5, 6], [7, 10], [2, 3], [7, 2], [7, 4], [2, 7], [2, 12], [10, 5], [10, 6], [3, 6], [3, 12], [6, 7], [6, 11], [1, 6], [3, 10], [11, 4], [7, 9], [1, 8], [12, 3], [8, 6], [7, 12], [2, 10], [6, 2], [4, 7], [9, 6], [3, 5], [4, 8], [6, 5], [7, 6], [9, 8], [5, 5], [10, 3], [8, 3], [6, 3], [4, 9], [10, 11], [9, 10], [4, 11], [8, 6], [5, 12], [2, 7], [2, 10], [12, 10], [9, 7], [5, 2], [6, 4], [5, 11], [2, 11], [10, 1], [4, 12], [3, 9], [2, 6], [6, 3], [9, 10], [7, 3], [10, 6], [2, 3], [7, 5], [1, 4]],
        practice: "Answer 20 questions from your times tables sheet.",
        paper: "Fill in your whole times tables sheet."
      },
      {
        id: "hand", type: "handwriting", emoji: "🖊️", colour: "coral",
        title: "English: handwriting",
        sub: "Tall letters, tails and neat sizing",
        paragraph: "A good friend is kind, caring and helpful. Friends play together, share ideas and make each other smile. They listen when someone is talking and help each other when things are difficult. Having good friends makes school a happy place to learn and have fun.",
        practice: "Learn tall letters and tails, then look at the paragraph.",
        paper: "Copy this paragraph in your neatest handwriting."
      },
      {
        id: "stone", type: "stoneage", emoji: "🔥", colour: "plum",
        title: "History: Stone Age survival",
        sub: "Draw and label a Palaeolithic person",
        practice: "Learn 5 things that helped Stone Age people survive.",
        paper: "Draw a Stone Age person. Label at least 3 things that helped them survive."
      },
      {
        id: "day", type: "commissioner", emoji: "🌍", colour: "sun",
        title: "Children's Commissioner for a Day",
        sub: "What would you change for children?",
        example: "I would make sure every child has a safe and happy place to play after school because it helps children have fun, make friends and stay healthy.",
        ideas: ["make more parks and safe play areas", "give every child a free healthy breakfast at school", "build safe cycle lanes to every school", "open more libraries with lots of books", "plant more trees to keep the air clean", "make sure every child can learn to swim", "have a kindness week in every school"],
        practice: "Think of one change you would make for children, and why.",
        paper: "Write your change and why. Then tell your family what you did on World Children's Day."
      }
    ]
  },
  {
    id: "hw-2026-11-16",
    due: "2026-11-16",
    title: "Character descriptions",
    skills: ["coladd"],
    missions: [
      {
        id: "spell", type: "spelling", emoji: "✏️", colour: "teal",
        title: "Spelling: sound-alike words",
        sub: "Homophones: look, write, check, then a test",
        tip: "These are homophones: they sound the same but are spelt differently and mean different things. Listen to the sentence to choose the right one!",
        words: [
          ["here", "Come over here, please."],
          ["hear", "I can hear the birds singing."],
          ["heel", "I have a blister on my heel."],
          ["heal", "The cut on my knee will heal soon."],
          ["main", "We walked along the main road."],
          ["mane", "The lion shook its fluffy mane."],
          ["mail", "The postman brought the mail."],
          ["male", "The male duck has a shiny green head."],
          ["knot", "Tie a knot in your shoelace."],
          ["not", "I am not tired yet."]
        ],
        pairs: [["here", "hear"], ["heel", "heal"], ["main", "mane"], ["mail", "male"], ["knot", "not"]],
        hints: { here: "a place", hear: "you hear with your ear!", heel: "the back of your foot", heal: "get better", main: "the most important or biggest", mane: "hair on a lion or horse", mail: "letters and parcels", male: "a boy animal or man", knot: "a twist in string or rope (the k is silent!)", not: "the opposite of yes" },
        paper: "Now write each word 10 times in your homework book, then ask a grown-up to test you."
      },
      {
        id: "add", type: "coladd", emoji: "➕", colour: "sky",
        title: "Maths: column addition",
        sub: "8 sums with carrying",
        sums: [[347, 26], [582, 41], [217, 73], [435, 58], [781, 24], [358, 67], [694, 36], [537, 82]],
        paper: "Copy each sum into your book in columns. Show the numbers you carry."
      },
      {
        id: "describe", type: "describe", emoji: "🦸", colour: "coral",
        title: "English: describe a character",
        sub: "Noun phrases, similes and time adverbials",
        example: [["Yesterday,", "time"], [" the brave, curly-haired boy", "noun"], [" crept through the dark forest ", ""], ["like a sneaky fox", "simile"], [".", ""]],
        builder: {
          time: ["Yesterday,", "One sunny morning,", "Last night,", "After school,", "Suddenly,", "At midnight,"],
          adj: ["brave", "kind", "tiny", "clever", "curly-haired", "sparkly-eyed", "cheeky", "gentle", "grumpy", "fearless"],
          action: ["crept through the dark forest", "skipped across the playground", "tiptoed down the creaky stairs", "zoomed around the park", "danced in the rain", "climbed the tallest tree"],
          simile: ["like a sneaky fox", "as fast as a cheetah", "like a bouncing bunny", "as quiet as a mouse", "like a roaring lion", "as light as a feather"]
        },
        paper: "Write your paragraph in your book in your neatest handwriting. Check capital letters, commas and full stops!"
      },
      {
        id: "rocks", type: "rocks", emoji: "🪨", colour: "plum",
        title: "Science: rock hunt",
        sub: "Find things made of rock at home",
        paper: "Copy your rock list into your book. Challenge: write the type of each rock too."
      },
      {
        id: "rights", type: "rights", emoji: "🌍", colour: "sun",
        title: "World Children's Day",
        sub: "Ask 3 people about children's rights",
        day: "Friday 20 November",
        paper: "Write down each person's answer in your book: who they are, which right, and why."
      }
    ]
  },
  {
    id: "hw-2026-11-09",
    due: "2026-11-09",
    title: "Iron Man week",
    skills: ["colsub"],
    missions: [
      {
        id: "spell", type: "spelling", emoji: "✏️", colour: "teal",
        title: "Spelling: 'ear' words",
        mark: "ear",
        sub: "Look, write, check. Then a grown-up test!",
        tip: "In these words, 'ear' says 'er', like in her. Listen: earth, learn, search.",
        words: [
          ["earth", "We live on planet earth."],
          ["early", "I woke up early this morning."],
          ["learn", "I want to learn to swim."],
          ["heard", "I heard a bird singing."],
          ["earn", "You can earn stars by working hard."],
          ["pearl", "The pearl was white and shiny."],
          ["search", "We had to search for the missing sock."],
          ["unearth", "The dog tried to unearth a bone in the garden."],
          ["earl", "The earl lived in a big castle."],
          ["rehearse", "We rehearse our class play every day."]
        ],
        paper: "Now write each word 10 times in your homework book, then ask a grown-up to test you."
      },
      {
        id: "sub", type: "colsub", emoji: "🧮", colour: "sky",
        title: "Maths: column subtraction",
        sub: "8 sums with exchanging",
        sums: [[263, 145], [576, 247], [734, 326], [481, 252], [314, 122], [639, 242], [302, 154], [750, 352]],
        paper: "Copy each sum into your book in columns. Show your exchanges by crossing out and writing the new number."
      },
      {
        id: "predict", type: "predict", emoji: "🤖", colour: "coral",
        title: "English: The Iron Man",
        sub: "Be a prediction detective",
        book: "The Iron Man", author: "Ted Hughes",
        clues: [
          { word: "IRON", emoji: "🔩", text: "Iron is a hard, heavy, strong metal. Gates, pans and nails can be made of iron." },
          { word: "MAN", emoji: "🧍", text: "A man is a grown-up person. So the Iron Man might look a bit like a person..." }
        ],
        sentences: [
          { start: "I think the Iron Man is", ideas: ["a giant robot", "a man made of metal", "a knight in shiny armour", "a big metal monster", "a friendly machine"] },
          { start: "I think he lives", ideas: ["on top of a cliff", "in a scrapyard full of old metal", "deep under the sea", "in a dark cave", "on a faraway planet"] },
          { start: "I think the story will be about", ideas: ["the Iron Man making a friend", "people who are scared of him", "a big battle", "him saving the world", "a child who helps him"] }
        ],
        paper: "Copy your 3 sentences into your book. Remember capital letters and full stops!"
      },
      {
        id: "compass", type: "compass", emoji: "🧭", colour: "plum",
        title: "Geography: compass map",
        sub: "North, south, east and west",
        // places on the map that count for each direction in the map hunt
        accept: {
          N: ["Inverness", "Aberdeen", "Glasgow", "Edinburgh", "North Sea"],
          NE: ["Aberdeen", "Edinburgh", "North Sea", "Middlesbrough"],
          E: ["North Sea", "Ipswich", "Middlesbrough", "York"],
          SE: ["London", "Dover", "Ipswich"],
          S: ["Exeter", "Southampton", "English Channel", "Bristol", "Oxford", "London", "Dover", "Cardiff"],
          SW: ["Exeter", "Cardiff", "Bristol"],
          W: ["Belfast", "Liverpool", "Cardiff"],
          NW: ["Inverness", "Glasgow", "Belfast"]
        },
        paper: "Write your answers on the lines in your book."
      },
      {
        id: "friend", type: "discuss", emoji: "💛", colour: "sun",
        title: "Talk time: good friends",
        sub: "What makes a good friend?",
        warmup: [
          ["Sharing your crayons", true],
          ["Leaving someone out of a game", false],
          ["Saying sorry when you get it wrong", true],
          ["Laughing when a friend falls over", false],
          ["Listening when a friend talks", true],
          ["Telling a friend's secret to everyone", false]
        ],
        questions: [
          { q: "What qualities does a good friend have?", ideas: ["Kind", "Honest", "Good at sharing", "Funny", "Sticks by you"] },
          { q: "How can you show kindness to your friends?", ideas: ["Share your things", "Say something nice", "Help when they are stuck", "Ask them to play"] },
          { q: "What should you do if you have a disagreement with a friend?", ideas: ["Take a deep breath", "Listen to their side", "Find a fair way", "Say sorry", "Ask a grown-up for help"] },
          { q: "Why is it important to listen to your friends?", ideas: ["So they feel cared about", "To understand how they feel", "Because you like being listened to"] },
          { q: "How can you help a friend who is feeling sad or worried?", ideas: ["Ask if they are okay", "Sit with them", "Give a hug if they want one", "Tell a grown-up"] }
        ]
      }
    ]
  },
  {
    id: "hw-2026-11-02",
    due: "2026-11-02",
    title: "Rocks and similes",
    done: true,
    skills: ["moreless"],
    spelling: {
      tip: "ai makes the 'ay' sound in the middle of a word: brain, afraid. In straight it's spelt aigh!",
      words: [
        ["straight", "Draw a straight line with a ruler."],
        ["campaign", "Our class ran a campaign to save the trees."],
        ["contain", "These boxes contain old toys."],
        ["brain", "Your brain helps you think."],
        ["faint", "I heard a faint knock at the door."],
        ["waist", "She tied a belt around her waist."],
        ["claim", "I claim the last biscuit!"],
        ["praise", "Our teacher gave us praise for good work."],
        ["complaint", "Dad made a complaint about the cold food."],
        ["afraid", "The kitten was afraid of the dog."]
      ]
    }
  },
  {
    id: "hw-2026-10-26",
    due: "2026-10-26",
    title: "Milo Imagines the World",
    done: true,
    skills: ["bonds10"],
    spelling: {
      tip: "ey can make the long 'ay' sound at the end of a word: they, grey, obey.",
      words: [
        ["hey", "Hey, wait for me!"],
        ["they", "They went to the park."],
        ["obey", "Dogs can learn to obey."],
        ["grey", "The sky was grey and cloudy."],
        ["prey", "The owl hunted its prey at night."],
        ["whey", "Little Miss Muffet ate her curds and whey."],
        ["purvey", "The bakery will purvey fresh bread to the cafe."],
        ["convey", "Pictures can convey how we feel."],
        ["disobey", "Don't disobey the lollipop lady."],
        ["survey", "We did a survey of our favourite fruits."]
      ]
    }
  }
];
