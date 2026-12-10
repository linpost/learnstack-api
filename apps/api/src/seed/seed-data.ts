export const SEED_PASSWORD = 'learnstack-demo';

export interface SeedLesson {
  title: string;
  body: string;
  estimatedMinutes: number;
}

export interface SeedCourse {
  title: string;
  description: string;
  published: boolean;
  lessons: SeedLesson[];
}

export interface SeedOrganization {
  name: string;
  slug: string;
  courses: SeedCourse[];
}

export const SEED_ORGANIZATIONS: SeedOrganization[] = [
  {
    name: 'Acme Academy',
    slug: 'acme',
    courses: [
      {
        title: 'JavaScript Basics',
        description: 'Variables, functions, closures and async code.',
        published: true,
        lessons: [
          {
            title: 'Variables and scope',
            body: [
              'Declare variables with const by default and let when the value must change. Avoid var: it is function-scoped and hoisted, which causes surprising bugs.',
              'const and let are block-scoped: a variable declared inside { } is not visible outside it. Reading a let or const variable before its declaration throws a ReferenceError (the temporal dead zone).',
            ].join('\n\n'),
            estimatedMinutes: 10,
          },
          {
            title: 'Functions',
            body: [
              'A function declaration is hoisted, so it can be called before it appears in the file. Function expressions and arrow functions are not.',
              'Arrow functions do not have their own this: they use the this of the surrounding code. That makes them a good fit for callbacks and a poor fit for object methods that need this.',
              'Default parameters (function greet(name = "there")) apply when an argument is undefined, not when it is null.',
            ].join('\n\n'),
            estimatedMinutes: 15,
          },
          {
            title: 'Closures',
            body: [
              'A closure is a function that remembers the variables of the scope it was created in, even after that scope has finished running.',
              'function counter() { let count = 0; return () => ++count; } returns a function that keeps its own private count. Each call to counter() creates a new, independent count.',
              'Closures capture variables, not values: if the variable changes later, the closure sees the new value. A let variable in a for loop gets a fresh binding on every iteration, which is why closures created in the loop see different values.',
            ].join('\n\n'),
            estimatedMinutes: 15,
          },
          {
            title: 'Promises and async/await',
            body: [
              'A promise represents a value that will be available later. It is pending, then either fulfilled with a value or rejected with an error.',
              'An async function always returns a promise. Inside it, await pauses until a promise settles and then returns its value or throws its error, so try/catch works as in synchronous code.',
              'Run independent operations at the same time with Promise.all([a(), b()]) instead of awaiting them one after the other. Promise.all rejects as soon as one promise rejects.',
            ].join('\n\n'),
            estimatedMinutes: 20,
          },
        ],
      },
      {
        title: 'TypeScript Generics',
        description: 'Draft: not visible to learners yet.',
        published: false,
        lessons: [
          {
            title: 'Generic functions',
            body: 'A generic function takes a type parameter, such as function first<T>(items: T[]): T | undefined, so the return type follows the argument type.',
            estimatedMinutes: 10,
          },
        ],
      },
    ],
  },
  {
    name: 'Bluebird School',
    slug: 'bluebird',
    courses: [
      {
        title: 'Python for Beginners',
        description: 'Lists and dictionaries.',
        published: true,
        lessons: [
          {
            title: 'Lists',
            body: 'A list is an ordered, mutable sequence: numbers = [3, 1, 2]. numbers.sort() sorts it in place and returns None; sorted(numbers) returns a new sorted list.',
            estimatedMinutes: 10,
          },
          {
            title: 'Dictionaries',
            body: 'A dictionary maps keys to values: ages = {"ada": 36}. ages["bob"] raises a KeyError when the key is missing; ages.get("bob") returns None instead.',
            estimatedMinutes: 10,
          },
        ],
      },
    ],
  },
];
