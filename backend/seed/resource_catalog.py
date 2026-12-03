"""Learning resources per topic as (title, channel, url).

The first entries for each topic are topic-specific pages; the rest are
broader channels and roadmaps.
"""

CP = "https://cp-algorithms.com/"
USACO = "https://usaco.guide/"
TUF = "https://takeuforward.org/blogs/data-structure-and-algorithm/"
A2Z = "https://takeuforward.org/prep-hub/strivers-a2z-dsa-sheet"
NEETCODE = "https://neetcode.io/roadmap"
ABDUL = "https://www.youtube.com/@abdul_bari"
MYCODE = "https://www.youtube.com/@mycodeschool"
FISET = "https://www.youtube.com/@WilliamFiset-videos"
BABBAR = "https://www.youtube.com/@LoveBabbar1"
APNA = "https://www.youtube.com/@ApnaCollegeOfficial"
ADITYA = "https://www.youtube.com/@AdityaVermaTheLearningHub"


def _usaco(title, path):
    return (title, "USACO Guide", USACO + path)


def _cp(title, path):
    return (title, "CP-Algorithms", CP + path)


def _tuf(title, path):
    return (title, "take U forward", TUF + path)


HANDBOOK = _usaco("Competitive Programmer's Handbook (PDF)", "CPH.pdf")


def _sheet(title):
    return (title, "take U forward", A2Z)


def _roadmap(title):
    return (title, "NeetCode", NEETCODE)


RESOURCE_CATALOG = {
    "arrays": [
        _usaco("Introduction to prefix sums", "silver/prefix-sums"),
        _sheet("A2Z DSA Sheet"), _roadmap("Arrays roadmap"),
    ],
    "strings": [
        _cp("Prefix function and KMP", "string/prefix-function.html"),
        _cp("String hashing", "string/string-hashing.html"),
        ("String algorithms playlist", "Abdul Bari", ABDUL), _roadmap("String problem patterns"),
    ],
    "hashing": [
        HANDBOOK,
        ("Hashing fundamentals", "mycodeschool", MYCODE), _sheet("Hash map patterns"),
    ],
    "two-pointers": [
        _usaco("Two pointers lesson", "silver/two-pointers"),
        _roadmap("Two pointer patterns"), _sheet("Array techniques"),
    ],
    "sliding-window": [
        _usaco("Sliding window lesson", "gold/sliding-window"),
        _roadmap("Sliding window guide"), ("Window techniques", "William Fiset", FISET),
    ],
    "binary-search": [
        _usaco("Binary search lesson", "silver/binary-search"),
        _cp("Binary search reference", "num_methods/binary_search.html"),
        ("Binary search explained", "Abdul Bari", ABDUL), _sheet("Binary search patterns"),
    ],
    "linked-list": [
        _tuf("Singly linked list operations", "singly-linked-list"),
        _tuf("Doubly linked list operations", "linked-lists/doubly-linked-list"),
        ("Linked list fundamentals", "mycodeschool", MYCODE), _roadmap("Linked list roadmap"),
    ],
    "stack-queue": [
        _tuf("Introduction to stacks", "introduction-to-stack"),
        _cp("Minimum stack and minimum queue", "data_structures/stack_queue_modification.html"),
        ("Stack and queue playlist", "Love Babbar", BABBAR), _roadmap("Monotonic stack patterns"),
    ],
    "recursion-backtracking": [
        _tuf("Recursion on arrays", "recursion-problem-solving-ii-array-traversal-sorting-check-and-reversal"),
        _tuf("Word Search II (backtracking)", "recursion-and-backtracking/word-search-ii"),
        _sheet("Recursion and backtracking"), ("Backtracking playlist", "Apna College", APNA),
    ],
    "trees": [
        _tuf("Binary tree terminology", "trees/binary-tree-data-structure"),
        ("Tree algorithms", "William Fiset", FISET), _roadmap("Binary tree roadmap"),
    ],
    "bst": [
        _tuf("BST introduction and operations", "binary-search-tree"),
        _tuf("Validate a binary search tree", "validate-binary-search-tree"),
        ("BST fundamentals", "mycodeschool", MYCODE), _sheet("Tree problem patterns"),
    ],
    "heaps": [
        _tuf("Introduction to heaps", "heaps-and-priority-queues/introduction-to-heap"),
        ("Heap data structure", "William Fiset", FISET), _roadmap("Priority queue patterns"),
    ],
    "graphs": [
        _usaco("Graph traversal", "silver/graph-traversal"),
        _cp("Depth-first search", "graph/depth-first-search.html"),
        _cp("Dijkstra's shortest paths", "graph/dijkstra.html"),
        ("Graph algorithms", "William Fiset", FISET), _roadmap("Graph roadmap"),
    ],
    "dynamic-programming": [
        HANDBOOK,
        _usaco("DP on trees", "gold/dp-trees"),
        ("Dynamic programming playlist", "Aditya Verma", ADITYA), _roadmap("DP roadmap"),
    ],
    "greedy": [
        HANDBOOK,
        ("Greedy algorithms", "Abdul Bari", ABDUL), _sheet("Greedy problem list"),
    ],
    "tries": [
        _tuf("Introduction to tries", "introduction-to-trie"),
        _tuf("Implement a trie", "trie-implementation"),
        _tuf("Maximum XOR with a trie", "maximum-xor-queries-trie"),
        ("Trie data structure", "William Fiset", FISET), _roadmap("Trie problem patterns"),
    ],
    "bit-manipulation": [
        HANDBOOK,
        _sheet("Bit manipulation playlist"), ("Bitwise techniques", "Apna College", APNA),
    ],
    "math": [
        _cp("Sieve of Eratosthenes", "algebra/sieve-of-eratosthenes.html"),
        ("Mathematics for algorithms", "Abdul Bari", ABDUL), ("Number theory practice", "Love Babbar", BABBAR),
    ],
}
