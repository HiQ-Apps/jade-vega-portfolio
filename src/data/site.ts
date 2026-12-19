export const site = {
	name: 'Jade Vega',
	role: 'Visual artist',
	description:
		'Jade Vega is an interdisciplinary artist based in Berkeley, California, working in printmaking, painting, sculpture and artist books.',
	email: 'jade.r.suico@gmail.com',
	instagram: {
		handle: '@indieredridinghood',
		url: 'https://www.instagram.com/indieredridinghood/',
	},
};

export const categorySlugs = [
	'painting',
	'print',
	'sculpture',
	'artist-books',
	'visual-diaries',
] as const;

export type CategorySlug = (typeof categorySlugs)[number];

export const categories: { slug: CategorySlug; name: string; statement?: string }[] = [
	{ slug: 'painting', name: 'painting' },
	{ slug: 'print', name: 'print' },
	{ slug: 'sculpture', name: 'sculpture' },
	{
		slug: 'artist-books',
		name: 'artist books',
		statement:
			'I create artist books as a way to explore and express personal emotions through a tangible product. Each piece is made entirely using traditional printmaking techniques. While the content is rooted in personal experience, my hope is that these books resonate with others and create space for reflection and connection.',
	},
	{ slug: 'visual-diaries', name: 'visual diaries' },
];
