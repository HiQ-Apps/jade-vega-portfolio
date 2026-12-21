// Her own words. Her long first paragraph is split at a sentence break so it is easier
// to read, and its opening sentence ("Jade Vega (1996) is an interdisciplinary artist
// based in Berkeley, California with core practices in printmaking techniques.") is left out.
export const bio = [
	"Jade's work is personal and explores the delicate intersections of memory, identity and self reflection. Through her work she invites viewers into a world where ephemeral moments, those fleeting fragments of memory, can shape who we are and how we perceive ourselves.",
	"Working across a variety of mediums while including personal writings, her art reflects both a deep personal exploration while simultaneously reaching for universal longing for connection. Jade's aim is always to evoke a sense of nostalgia and vulnerability, drawing on soft, dreamlike imagery, along with a gentle color palette all intended to stir emotional and personal recollections. Through this, she strives to make art that not only speaks to her own journey but also mirrors the universal search for meaning and identity.",
	'Jade earned her Bachelor of Arts degree from the University of California, Davis, and presented her first solo exhibition at the Herger Gallery in Fairfield, California. She continues to create art that blurs the lines between personal expression and collective memory, offering a space where emotions, thoughts, and experiences intersect in poetic and tangible ways.',
];

type Entry = { year: string; text: string; title?: string; detailLabel?: string; detail?: string };

export const cv: { heading: string; entries: Entry[] }[] = [
	{
		heading: 'Education',
		entries: [
			{ year: '2021–2023', title: 'B.A., Studio Arts, Museum Studies', text: 'University of California, Davis' },
			{ year: '2018–2021', title: 'A.A., Studio Arts', text: 'Solano Community College' },
		],
	},
	{
		heading: 'Solo exhibitions',
		entries: [{ year: '2024', title: 'I’m Not Entirely Here, I’m Not Entirely There', text: 'Fairfield, CA' }],
	},
	{
		heading: 'Group exhibitions',
		entries: [
			{ year: '2023', title: 'LISTEN TO ME', text: 'The Basement Gallery, Davis, CA' },
			{ year: '2023', title: 'It’s Alive', text: 'Good Mother Studio, Oakland, CA' },
			{ year: '2023', title: 'Childish Dream', text: 'The Basement Gallery, Davis, CA' },
			{ year: '2022', title: 'Art Free for All', text: 'The Basement Gallery, Davis, CA' },
			{ year: '2021', title: 'Mission Art and Comic Expo', text: 'Evolved SF, San Francisco, CA' },
			{ year: '2019', title: 'LOVE', text: 'Herger Gallery, Fairfield, CA' },
		],
	},
	{
		heading: 'Curatorial',
		entries: [
			{
				year: '2023',
				title: 'Childish Dream',
				text: 'Davis, CA. Co-curated with Emmanuel Camacho Larios and Kaiden Zaldumbide.',
				detailLabel: 'Showcasing 32 artists',
				detail:
					'Aramo Olaya, Tom Neill, Merritt Hill, Kimberly Fuentes, Lorelei Taybi, Alice Herbert, Lacee Hodge, Edwin Karle, Kathlyn Nicole Periquet, Angel Leong, Nadia Dean, Noelle Benitez, Linda Hayden, Ben Batom, Jade Vega, LeeAnne Boot, Jesse Saldivar, Zixi Wang, Trinity Salazar, Ricardo Ramirez, Breanna Garman, Cerina Marie Smit, Jasmine Rios, Emilie Kim, Lola Stephens, Isabella Terry Dobrovolsky, Shannon Marshall, Abby O’Sullivan, Neida Cruz, Lina Tellefsen, Indranil Basu, Mia Phan',
			},
			{
				year: '2022',
				title: 'Rebel in the Underground',
				text: 'Davis, CA. Co-curated with Emmanuel Camacho Larios and Kaiden Zaldumbide.',
				detailLabel: 'Showcasing 20 artists',
				detail:
					'Mia Rassam, Linda Hayden, Ellie Shafiei, Qing Wen, Nastassia Choi, Emmanuel Camacho Larios, Meredith Scott, Ben Batom, Katja Zimmer, Chenyang Zhou, Ian Mccue, Zixi Wang, Raji Scoggin, Clariss Bolanos, Emilia Souza, Andrew Thompson, Kaden Ezra Umana, Jasmine Rios, Alice Herbert, Wren Tran',
			},
		],
	},
	{
		heading: 'Special projects',
		entries: [{ year: '2019', title: 'Flores De Vida', text: 'Public mural, Solano Mall, Fairfield, CA' }],
	},
	{
		heading: 'Awards',
		entries: [
			{ year: '2023', title: 'Artist Department Citation Award', text: 'University of California, Davis' },
			{ year: '2020', title: 'Artist Grant', text: 'Solano Community College' },
		],
	},
];
